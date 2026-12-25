"""Only synthetic image bytes. Original files and non-image downloads stay intact."""
import base64
import http.client
from pathlib import Path
import struct
import sys
import tempfile
import threading
import unittest
from unittest.mock import Mock
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import library
from thumbnails import ThumbnailCache, downsample


def png(width=2400, height=1200):
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
    rows = (b'\0' + b'\x00\x66\xc0\x88' * width) * height
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',struct.pack('>2I5B',width,height,8,6,0,0,0)) +
            chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


class ThumbnailTests(unittest.TestCase):
    def test_bounded_lru_uses_content_and_mime_not_file_name_or_updated_time(self):
        build = Mock(side_effect=lambda path, mime: (bytes([int(path)]) * 6, 'image/png'))
        cache = ThumbnailCache(build, max_bytes=12)
        for key in ['1','2','1','3','1','2']:
            self.assertEqual(cache.get(key, 'image/jpeg', key)[0], bytes([int(key)]) * 6)
        self.assertEqual(build.call_count, 4)
        self.assertIsNone(cache.get('1','image/svg+xml','1'))
        self.assertIsNone(cache.get('2','application/octet-stream','2'))
        self.assertEqual(build.call_count, 4)

    def test_failed_decoder_does_not_hide_original_or_fill_cache(self):
        cache = ThumbnailCache(Mock(side_effect=OSError('unavailable')))
        self.assertIsNone(cache.get('1','image/png','1'))

    @unittest.skipUnless(sys.platform == 'darwin', 'ImageIO is supplied by macOS')
    def test_imageio_respects_dimensions_and_preserves_transparency(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'untitled'
            path.write_bytes(png())
            output,mime=downsample(path,'image/png')
            self.assertEqual(mime,'image/png')
            self.assertEqual(struct.unpack('>II',output[16:24]),(640,320))
            self.assertEqual(output[25],6)
            path.write_bytes(png(1200,600))
            self.assertIsNone(downsample(path,'image/png'))
            path.write_bytes(png(80,40))
            self.assertIsNone(downsample(path,'image/png'))
            path.write_bytes(b'broken')
            self.assertIsNone(downsample(path,'image/png'))

    def test_thumbnail_route_checks_liveness_and_version_and_keeps_original(self):
        with tempfile.TemporaryDirectory() as folder:
            store=library.Store(Path(folder))
            def upload(data, lid=None):
                return store.import_uploads('Figures',[{'path':'test.png','data':base64.b64encode(data).decode()}],
                                           library_id=lid, options={'auto_export':False})['library_id']
            original=png()
            lid=upload(original)
            row=store.state()['images'][0]
            server=library.make_server(store)
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            def fetch(query):
                conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=4)
                try:
                    conn.request('GET',row['url']+query)
                    resp=conn.getresponse()
                    self.assertEqual(resp.getheader('Cache-Control'),'no-store')
                    return resp.status,resp.read()
                finally:
                    conn.close()
            try:
                first=fetch('?thumb=1')[1]
                if sys.platform=='darwin':
                    self.assertNotEqual(first,original)
                else:
                    self.assertEqual(first,original)
                self.assertEqual(fetch(''),(200,original))
                changed=png(100,50)
                upload(changed,lid)
                self.assertEqual(fetch('?thumb=1'),(200,changed))
                store.delete('image',row['id'])
                self.assertEqual(fetch('?thumb=1')[0],404)
            finally:
                server.shutdown()
                server.server_close()
                thread.join(3)
