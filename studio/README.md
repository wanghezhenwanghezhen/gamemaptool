# GameMapTool post-processing

Copyright 2026 wanghezhenwanghezhen. Distributed as part of GameMapTool under Apache-2.0.

The seven modules in this directory come from the author's Three Env Art Studio (web/src). The baseline commit is recorded in lock.json. This snapshot includes subsequent changes to post.js, style-channels.js, style-paint.js and art-directions.js, plus solar-film.js and map-art-kernel.js. The baseline alone cannot reproduce this version. The file hashes here pin the exact bytes, including line endings.

Serve the modules together under /studio/ with tools/studio.mjs. Import createPost from /studio/post.js and pass the host's Three.js r160 namespace and WebGLRenderer. Dispose the pass when leaving the project. A second host can mount the same verified files at its existing module prefix. Keep relative imports and their version queries intact. The historical upstream lock remains available for replay. No environment artwork, scene lists, user preferences or project models are bundled here.
