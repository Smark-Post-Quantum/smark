# Third-party notices

## memvo

https://github.com/memvo/memvo, commit 47529b4.

Used here:

- `src/pq/slhdsa.mjs` is a JavaScript port of `src/memvo/pq/slhdsa.py`.
- `src/pq/seal.mjs` follows the Merkle layout and seal/proof design of `src/memvo/pq/seal.py`.
- `src/pq/box.mjs` follows the ML-KEM-768 + X25519 construction of `src/memvo/pq/box.py`.
- `test/fixtures/slhdsa_acvp.json` is copied unchanged (NIST ACVP vectors, as collected by memvo).

```
MIT License

Copyright (c) 2026 Memvo contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
