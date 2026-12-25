"""Optional macOS Image I/O previews. No disk cache and no third-party codecs."""
from collections import OrderedDict
from contextlib import ExitStack
from functools import lru_cache
import os
import sys
import threading

RASTER = {'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp'}
MAX_EDGE = 640
SMALL_AREA = 1024 ** 2


class _ImageIO:
    """Declare only the Core Foundation and Image I/O functions used below."""
    def __init__(self):
        import ctypes as c
        ptr, size, index, flag = c.c_void_p, c.c_size_t, c.c_long, c.c_ubyte

        def framework(name):
            return c.CDLL('/System/Library/Frameworks/' + name + '.framework/' + name)

        cf, io, cg = map(framework, ('CoreFoundation', 'ImageIO', 'CoreGraphics'))

        def bind(lib, name, result, *args):
            fn = getattr(lib, name)
            fn.restype, fn.argtypes = result, args
            return fn

        self.release = bind(cf, 'CFRelease', None, ptr)
        self.file_url = bind(cf, 'CFURLCreateFromFileSystemRepresentation', ptr, ptr, c.c_char_p, index, flag)
        self.data = bind(cf, 'CFDataCreateMutable', ptr, ptr, index)
        self.length = bind(cf, 'CFDataGetLength', index, ptr)
        self.bytes = bind(cf, 'CFDataGetBytePtr', ptr, ptr)
        self.number = bind(cf, 'CFNumberCreate', ptr, ptr, c.c_int, ptr)
        self.string = bind(cf, 'CFStringCreateWithCString', ptr, ptr, c.c_char_p, c.c_uint32)
        self.options = bind(cf, 'CFDictionaryCreateMutable', ptr, ptr, index, ptr, ptr)
        self.put = bind(cf, 'CFDictionarySetValue', None, ptr, ptr, ptr)
        self.source = bind(io, 'CGImageSourceCreateWithURL', ptr, ptr, ptr)
        self.properties = bind(io, 'CGImageSourceCopyPropertiesAtIndex', ptr, ptr, size, ptr)
        self.count = bind(io, 'CGImageSourceGetCount', size, ptr)
        self.lookup = bind(cf, 'CFDictionaryGetValue', ptr, ptr, ptr)
        self.read_number = bind(cf, 'CFNumberGetValue', flag, ptr, c.c_int, ptr)
        self.pixel_width = ptr.in_dll(io, 'kCGImagePropertyPixelWidth').value
        self.pixel_height = ptr.in_dll(io, 'kCGImagePropertyPixelHeight').value
        self.thumbnail = bind(io, 'CGImageSourceCreateThumbnailAtIndex', ptr, ptr, size, ptr)
        self.dest = bind(io, 'CGImageDestinationCreateWithData', ptr, ptr, ptr, size, ptr)
        self.add = bind(io, 'CGImageDestinationAddImage', None, ptr, ptr, ptr)
        self.finish = bind(io, 'CGImageDestinationFinalize', flag, ptr)
        self.alpha = bind(cg, 'CGImageGetAlphaInfo', c.c_uint32, ptr)
        self.width = bind(cg, 'CGImageGetWidth', size, ptr)
        self.height = bind(cg, 'CGImageGetHeight', size, ptr)
        self.true = ptr.in_dll(cf, 'kCFBooleanTrue').value
        self.keys = {k:ptr.in_dll(io, 'kCGImageSource'+k).value for k in
                     ('CreateThumbnailFromImageAlways', 'CreateThumbnailWithTransform', 'ThumbnailMaxPixelSize')}

    def read(self, path, mime):
        import ctypes as c
        # Every Create rule object is owned until encoding finishes. The dictionary
        # has no retain/release callbacks, so keep its values alive explicitly.
        with ExitStack() as stack:
            def own(value):
                if not value:
                    raise ValueError('Image I/O could not create this preview')
                stack.callback(self.release, value)
                return value

            raw = os.fsencode(path)
            url = own(self.file_url(None, raw, len(raw), False))
            source = own(self.source(url, None))
            # A single small picture is already cheap to decode. Read only its
            # header, avoiding a decode + re-encode. Keep animations still in
            # the grid; their original is available in the full viewer.
            properties = own(self.properties(source, 0, None))

            def dimension(key):
                value = self.lookup(properties, key)
                result = c.c_int64()
                if not value or not self.read_number(value, 4, c.byref(result)):  # kCFNumberSInt64Type
                    raise ValueError('missing image dimensions')
                return result.value

            width, height = dimension(self.pixel_width), dimension(self.pixel_height)
            if width <= 0 or height <= 0:
                return None
            if self.count(source) == 1 and width * height <= SMALL_AREA and max(width, height) <= 1600:
                return None
            limit = own(self.number(None, 3, c.byref(c.c_int32(MAX_EDGE))))  # kCFNumberSInt32Type
            options = own(self.options(None, 0, None, None))
            self.put(options, self.keys['CreateThumbnailFromImageAlways'], self.true)
            self.put(options, self.keys['CreateThumbnailWithTransform'], self.true)
            self.put(options, self.keys['ThumbnailMaxPixelSize'], limit)
            image = own(self.thumbnail(source, 0, options))
            if max(self.width(image), self.height(image)) > MAX_EDGE:
                return None
            # Encode opaque previews as JPEG. kCGImageAlphaNone and both
            # skip layouts have no transparency to preserve.
            jpeg = self.alpha(image) in (0, 5, 6)
            uti = own(self.string(None, b'public.jpeg' if jpeg else b'public.png', 0x08000100))
            data = own(self.data(None, 0))
            dest = own(self.dest(data, uti, 1, None))
            self.add(dest, image, None)
            if not self.finish(dest) or not self.length(data):
                return None
            return c.string_at(self.bytes(data), self.length(data)), 'image/jpeg' if jpeg else 'image/png'


@lru_cache(maxsize=1)
def _codec():
    try:
        return _ImageIO() if sys.platform == 'darwin' else None
    except (OSError, AttributeError, ValueError):
        return None


def downsample(path, mime):
    codec = _codec()
    if codec and mime in RASTER:
        try:
            return codec.read(path, mime)
        except (ValueError, OSError):
            return None


class ThumbnailCache:
    """One bounded, in-memory LRU per live server. Never authorize by cache hit."""
    def __init__(self, build=downsample, max_bytes=32*1024**2):
        self.build = build
        self.max_bytes = max_bytes
        self.entries = OrderedDict()
        self.size = 0
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(2)

    def get(self, digest, mime, path):
        if mime not in RASTER:
            return None
        key = (digest, mime)
        with self.slots:
            with self.lock:
                if key in self.entries:
                    self.entries.move_to_end(key)
                    return self.entries[key]
            try:
                result = self.build(path, mime)
            except (ValueError, OSError):
                return None
            if result and len(result[0]) > self.max_bytes:
                return result
            with self.lock:
                if key not in self.entries:
                    self.entries[key] = result
                    if result:
                        self.size += len(result[0])
                    while self.size > self.max_bytes or len(self.entries) > 512:
                        _, removed = self.entries.popitem(last=False)
                        if removed:
                            self.size -= len(removed[0])
            return result
