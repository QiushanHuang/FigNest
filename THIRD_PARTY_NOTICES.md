# Third-party notices

FigNest 4.6.0 for macOS uses the following runtime components. Their original notices are in `assets/licenses` in the source tree and `Contents/Resources/assets/licenses` inside the Mac application. The release bundle also includes `Contents/Resources/LOCAL_RUNTIME.txt` and `Contents/Resources/PYTHON-LICENSE.txt`.

| Component | Version and notice |
| --- | --- |
| CPython | 3.12.14 · [PSF license and historical notices](assets/licenses/Python-3.12.14-LICENSE.txt) |
| PyInstaller bootloader | 6.22.3 · [COPYING and bootloader exception](assets/licenses/PyInstaller-6.22.3-COPYING.txt) |
| OpenSSL | 3.6.4 · [Apache 2.0 license](assets/licenses/OpenSSL-3.6.4-LICENSE.txt) |
| mpdecimal | 4.0.1 · [Copyright and BSD notice](assets/licenses/Mpdecimal-COPYRIGHT.txt) |
| liblzma / XZ Utils | 5.8.4 · [0BSD license](assets/licenses/XZ-0BSD-LICENSE.txt) and [component overview](assets/licenses/XZ-COPYING.txt) |
| SQLite | 3.53.4 · [Public-domain dedication](assets/licenses/SQLite-PUBLIC-DOMAIN.txt) |

PyInstaller relocates the Python runtime and its dependent libraries for standalone use. macOS supplies AppKit, WebKit, Image I/O and system libraries, including the Expat library used by this build. The runtime inventory records versions seen on the build host. System library versions can differ on another Mac.

Earlier notices remain in the source tree for historical packages. The application icon was created for FigNest with AI assistance. Other products mentioned in documentation retain their names and rights.
