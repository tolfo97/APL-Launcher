using System;
using System.Collections.Generic;
using System.Text;

namespace APL.Setup
{
    /// <summary>
    /// The TV's QR encoder (launcher/js/qr.js), ported line for line: byte mode,
    /// error correction M, versions 1 to 15 (up to 412 characters — a package
    /// part is at most 372). Matrix(text) returns the modules, true = dark;
    /// the Settings page draws them with a 4-module quiet zone, as the TV does.
    /// </summary>
    internal static class Qr
    {
        // Error correction M: [EC codewords per block, blocks of group 1, data per block, blocks of group 2, data per block]
        private static readonly int[][] EcM =
        {
            null, new[] { 10, 1, 16, 0, 0 }, new[] { 16, 1, 28, 0, 0 }, new[] { 26, 1, 44, 0, 0 },
            new[] { 18, 2, 32, 0, 0 }, new[] { 24, 2, 43, 0, 0 }, new[] { 16, 4, 27, 0, 0 },
            new[] { 18, 4, 31, 0, 0 }, new[] { 22, 2, 38, 2, 39 }, new[] { 22, 3, 36, 2, 37 },
            new[] { 26, 4, 43, 1, 44 }, new[] { 30, 1, 50, 4, 51 }, new[] { 22, 6, 36, 2, 37 },
            new[] { 22, 8, 37, 1, 38 }, new[] { 24, 4, 40, 5, 41 }, new[] { 24, 5, 41, 5, 42 }
        };
        private static readonly int[][] Align =
        {
            null, new int[0], new[] { 6, 18 }, new[] { 6, 22 }, new[] { 6, 26 }, new[] { 6, 30 },
            new[] { 6, 34 }, new[] { 6, 22, 38 }, new[] { 6, 24, 42 }, new[] { 6, 26, 46 },
            new[] { 6, 28, 50 }, new[] { 6, 30, 54 }, new[] { 6, 32, 58 }, new[] { 6, 34, 62 },
            new[] { 6, 26, 46, 66 }, new[] { 6, 26, 48, 70 }
        };

        private static int Gmul(int x, int y)
        {
            int z = 0;
            for (int i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >> 7) * 0x11d); z ^= ((y >> i) & 1) * x; }
            return z & 0xff;
        }

        private static int[] RsDivisor(int deg)
        {
            var r = new List<int>();
            for (int i = 0; i < deg - 1; i++) r.Add(0);
            r.Add(1);
            int root = 1;
            for (int i = 0; i < deg; i++)
            {
                for (int j = 0; j < r.Count; j++)
                {
                    r[j] = Gmul(r[j], root);
                    if (j + 1 < r.Count) r[j] ^= r[j + 1];
                }
                root = Gmul(root, 2);
            }
            return r.ToArray();
        }

        private static int[] RsRemainder(int[] data, int[] div)
        {
            var r = new List<int>();
            foreach (int ignored in div) r.Add(0);
            foreach (int b in data)
            {
                int f = b ^ r[0];
                r.RemoveAt(0);
                r.Add(0);
                for (int i = 0; i < div.Length; i++) r[i] ^= Gmul(div[i], f);
            }
            return r.ToArray();
        }

        private static void Encode(string text, out int ver, out List<int> words)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(text ?? "");
            ver = 0;
            int[] e = null;
            for (int v = 1; v <= 15; v++)
            {
                e = EcM[v];
                int cap = e[1] * e[2] + e[3] * e[4];
                if (4 + (v < 10 ? 8 : 16) + bytes.Length * 8 <= cap * 8) { ver = v; break; }
            }
            if (ver == 0) throw new InvalidOperationException("text too long for a QR code");
            e = EcM[ver];
            int dataLen = e[1] * e[2] + e[3] * e[4];
            var bits = new List<int>();
            Action<int, int> put = (val, n) =>
            {
                for (int i = n - 1; i >= 0; i--) bits.Add((val >> i) & 1);
            };
            put(4, 4);
            put(bytes.Length, ver < 10 ? 8 : 16);
            foreach (byte b in bytes) put(b, 8);
            put(0, Math.Min(4, dataLen * 8 - bits.Count));
            while (bits.Count % 8 != 0) bits.Add(0);
            var data = new List<int>();
            for (int i = 0; i < bits.Count; i += 8)
            {
                int b = 0;
                for (int j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
                data.Add(b);
            }
            for (int pad = 0xec; data.Count < dataLen; pad ^= 0xec ^ 0x11) data.Add(pad);

            var blocks = new List<int[]>();
            var ecc = new List<int[]>();
            int[] div = RsDivisor(e[0]);
            int k = 0;
            for (int i = 0; i < e[1] + e[3]; i++)
            {
                int n = i < e[1] ? e[2] : e[4];
                int[] blk = data.GetRange(k, n).ToArray();
                k += n;
                blocks.Add(blk);
                ecc.Add(RsRemainder(blk, div));
            }
            words = new List<int>();
            int maxLen = Math.Max(e[2], e[4]);
            for (int i = 0; i < maxLen; i++)
                foreach (int[] bl in blocks) if (i < bl.Length) words.Add(bl[i]);
            for (int i = 0; i < e[0]; i++)
                foreach (int[] ec in ecc) words.Add(ec[i]);
        }

        internal static bool[,] Matrix(string text)
        {
            int ver;
            List<int> words;
            Encode(text, out ver, out words);
            int size = 17 + ver * 4;
            var mod = new bool[size, size];
            var fn = new bool[size, size];
            Action<int, int, bool> set = (x, y, dark) => { mod[y, x] = dark; fn[y, x] = true; };

            for (int i = 0; i < size; i++) { set(6, i, i % 2 == 0); set(i, 6, i % 2 == 0); }
            Action<int, int> finder = (cx, cy) =>
            {
                for (int dy = -4; dy <= 4; dy++)
                    for (int dx = -4; dx <= 4; dx++)
                    {
                        int d = Math.Max(Math.Abs(dx), Math.Abs(dy)), xx = cx + dx, yy = cy + dy;
                        if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, d != 2 && d != 4);
                    }
            };
            finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
            int[] al = Align[ver];
            int last = al.Length - 1;
            for (int i = 0; i < al.Length; i++)
                for (int j = 0; j < al.Length; j++)
                {
                    if ((i == 0 && j == 0) || (i == 0 && j == last) || (i == last && j == 0)) continue;
                    for (int dy = -2; dy <= 2; dy++)
                        for (int dx = -2; dx <= 2; dx++)
                            set(al[i] + dx, al[j] + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
                }
            Action<int> format = mask =>
            {
                int d = mask, rem = d;   // M = 00
                for (int q = 0; q < 10; q++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
                int b = ((d << 10) | rem) ^ 0x5412;
                Func<int, bool> bit = n => ((b >> n) & 1) != 0;
                for (int q = 0; q <= 5; q++) set(8, q, bit(q));
                set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
                for (int q = 9; q < 15; q++) set(14 - q, 8, bit(q));
                for (int q = 0; q < 8; q++) set(size - 1 - q, 8, bit(q));
                for (int q = 8; q < 15; q++) set(8, size - 15 + q, bit(q));
                set(8, size - 8, true);
            };
            format(0);
            if (ver >= 7)
            {
                int rem = ver;
                for (int i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
                int vb = (ver << 12) | rem;
                for (int i = 0; i < 18; i++)
                {
                    bool c = ((vb >> i) & 1) != 0;
                    int a = size - 11 + (i % 3), bb = i / 3;
                    set(a, bb, c); set(bb, a, c);
                }
            }
            int bi = 0;
            for (int right = size - 1; right >= 1; right -= 2)
            {
                if (right == 6) right = 5;
                for (int vert = 0; vert < size; vert++)
                    for (int jj = 0; jj < 2; jj++)
                    {
                        int xx = right - jj;
                        bool up = ((right + 1) & 2) == 0;
                        int yy = up ? size - 1 - vert : vert;
                        if (!fn[yy, xx] && bi < words.Count * 8)
                        {
                            mod[yy, xx] = ((words[bi >> 3] >> (7 - (bi & 7))) & 1) != 0;
                            bi++;
                        }
                    }
            }
            Action<int> applyMask = m =>
            {
                for (int y = 0; y < size; y++)
                    for (int x = 0; x < size; x++)
                    {
                        if (fn[y, x]) continue;
                        bool inv;
                        switch (m)
                        {
                            case 0: inv = (x + y) % 2 == 0; break;
                            case 1: inv = y % 2 == 0; break;
                            case 2: inv = x % 3 == 0; break;
                            case 3: inv = (x + y) % 3 == 0; break;
                            case 4: inv = (x / 3 + y / 2) % 2 == 0; break;
                            case 5: inv = (x * y) % 2 + (x * y) % 3 == 0; break;
                            case 6: inv = ((x * y) % 2 + (x * y) % 3) % 2 == 0; break;
                            default: inv = ((x + y) % 2 + (x * y) % 3) % 2 == 0; break;
                        }
                        if (inv) mod[y, x] = !mod[y, x];
                    }
            };
            Func<int> penalty = () =>
            {
                int p = 0, dark = 0;
                for (int y = 0; y < size; y++)
                {
                    int run = 1;
                    for (int x = 1; x <= size; x++)
                    {
                        if (x < size && mod[y, x] == mod[y, x - 1]) run++;
                        else { if (run >= 5) p += run - 2; run = 1; }
                    }
                }
                for (int x = 0; x < size; x++)
                {
                    int run = 1;
                    for (int y = 1; y <= size; y++)
                    {
                        if (y < size && mod[y, x] == mod[y - 1, x]) run++;
                        else { if (run >= 5) p += run - 2; run = 1; }
                    }
                }
                for (int y = 0; y < size - 1; y++)
                    for (int x = 0; x < size - 1; x++)
                    {
                        bool c = mod[y, x];
                        if (c == mod[y, x + 1] && c == mod[y + 1, x] && c == mod[y + 1, x + 1]) p += 3;
                    }
                for (int y = 0; y < size; y++)
                    for (int x = 0; x < size; x++) if (mod[y, x]) dark++;
                p += Math.Abs(dark * 20 - size * size * 10) / (size * size) * 10;
                return p;
            };
            int best = 0, bestP = int.MaxValue;
            for (int m = 0; m < 8; m++)
            {
                applyMask(m);
                format(m);
                int pp = penalty();
                if (pp < bestP) { bestP = pp; best = m; }
                applyMask(m);
            }
            applyMask(best);
            format(best);
            return mod;
        }
    }
}
