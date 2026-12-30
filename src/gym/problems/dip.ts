import type { ProgramProblem } from "../types";

interface Parts extends Omit<ProgramProblem, "lang" | "starter" | "answer"> {
  /** Lines above: imports, and helpers that are given. */
  top?: string;
  stub: string;
  fn: string;
  main: string;
}
const r = String.raw;
const py = ({ top, stub, fn, main, ...p }: Parts): ProgramProblem => {
  const join = (f: string) => `${[top, f, main].filter(Boolean).map((s) => s!.trim()).join("\n\n")}\n`;
  return { ...p, lang: "python", starter: join(stub), answer: join(fn) };
};

/** An image is typed in as its rows, then a blank line. */
const IMAGE = r`
def read_image():
    rows = []
    while True:
        row = input().split()
        if not row:
            return rows
        rows.append([int(v) for v in row])`;
const SHOW = r`
def show(image):
    for row in image:
        print(*row)`;
const BOTH = `${IMAGE}\n${SHOW}`;
const SEGMENT = "1 1 2 3\n0 2 2 1\n1 1 0 3\n2 1 1 1\n\n";
const SPOTS = "0 1 0 0 1\n1 1 0 1 1\n0 0 1 0 0\n1 0 0 1 1\n\n";
const NOISY = "10 12 11 10\n12 200 13 11\n11 10 0 12\n10 11 12 10\n\n";
const EDGE = "10 10 10 50 50\n10 10 10 50 50\n10 10 10 50 50\n10 10 10 50 50\n\n";
const RAMP = "1 2 3 4\n2 4 6 8\n3 6 9 12\n4 8 12 16\n\n";

export const DIP: ProgramProblem[] = [
  // Unit 1
  py({
    id: "dip-size", unit: 1, title: "How much space an image takes", papers: 1,
    ask: "An image has M rows, N columns and k bits per pixel. Return its number of grey levels, its size in bits, and its size in kilobytes (1 KB is 1024 bytes).",
    stub: r`
def size(M, N, k):
    levels = 0
    bits = 0
    kb = 0
    return levels, bits, kb`,
    fn: r`
def size(M, N, k):
    levels = 2 ** k
    bits = M * N * k
    kb = bits / 8 / 1024
    return levels, bits, kb`,
    main: r`
M, N, k = map(int, input().split())
levels, bits, kb = size(M, N, k)
print(levels)
print(bits)
print(f"{kb:.2f}")`,
    tests: ["512 512 8\n", "1024 1024 8\n", "256 256 4\n", "64 48 1\n"],
    hints: ["k bits can be written in 2 ** k ways, and each is a grey level.", "Every pixel takes k bits, and there are M * N pixels.", "Eight bits make a byte, and 1024 bytes a kilobyte."],
    exam: "Write b = M × N × k first, then divide by 8 for bytes and by 1024 for KB.",
  }),
  py({
    id: "dip-distance", unit: 1, title: "Euclidean, D4 and D8 distances", papers: 3,
    ask: "p is the pixel (x, y) and q is (s, t). Return the Euclidean, city-block (D4) and chessboard (D8) distances between them.",
    top: "from math import sqrt",
    stub: r`
def distances(x, y, s, t):
    return 0, 0, 0`,
    fn: r`
def distances(x, y, s, t):
    dx = abs(x - s)
    dy = abs(y - t)
    return sqrt(dx * dx + dy * dy), dx + dy, max(dx, dy)`,
    main: r`
x, y, s, t = map(int, input().split())
e, d4, d8 = distances(x, y, s, t)
print(f"{e:.3f} {d4} {d8}")`,
    tests: ["0 0 3 3\n", "2 1 5 5\n", "4 4 4 9\n", "7 2 1 0\n"],
    hints: ["Only the gaps |x - s| and |y - t| matter.", "D4 adds the two gaps, and D8 takes the larger one."],
    exam: "These distances depend only on the coordinates. The pixel values matter only when the question asks for a path.",
  }),
  py({
    id: "dip-path", unit: 1, title: "Shortest 4-path and 8-path", papers: 3,
    ask: "Two pixels are joined only through pixels whose values are in V. Return the fewest steps from the top left pixel to the bottom right one, or -1 if there is no path. ways is 4 or 8.",
    top: `from collections import deque\n${IMAGE}`,
    stub: r`
def path(image, V, ways):
    # BFS from (0, 0)
    return -1`,
    fn: r`
def path(image, V, ways):
    # BFS from (0, 0)
    rows, cols = len(image), len(image[0])
    if image[0][0] not in V:
        return -1
    steps = {(0, 0): 0}
    queue = deque([(0, 0)])
    while queue:
        x, y = queue.popleft()
        if (x, y) == (rows - 1, cols - 1):
            return steps[(x, y)]
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if dx == dy == 0 or (ways == 4 and dx != 0 and dy != 0):
                    continue
                new = (x + dx, y + dy)
                if 0 <= new[0] < rows and 0 <= new[1] < cols and new not in steps:
                    if image[new[0]][new[1]] in V:
                        steps[new] = steps[(x, y)] + 1
                        queue.append(new)
    return -1`,
    main: r`
image = read_image()
V = set(map(int, input().split()))
print(path(image, V, 4), path(image, V, 8))`,
    tests: [`${SEGMENT}0 1 2\n`, `${SEGMENT}0 1\n`, `${SEGMENT}1 2\n`, "1 0 1\n1 1 1\n0 0 1\n\n1\n", "0 1\n1 0\n\n0\n"],
    hints: ["This is BFS on a grid. A neighbour counts only if its value is in V.", "The 4-neighbours share a side: exactly one of dx and dy is 0.", "The first time BFS takes out the goal, its step count is the shortest."],
    exam: "When no path exists, say so and name the pixel where it breaks.",
  }),
  py({
    id: "dip-components", unit: 1, title: "Count the connected components", papers: 2,
    ask: "Pixels of value 1 are the object. Return how many separate objects there are, where touching pixels are those joined by a side (ways = 4), or by a side or a corner (ways = 8).",
    top: IMAGE,
    stub: r`
def components(image, ways):
    return 0`,
    fn: r`
def components(image, ways):
    seen = set()
    count = 0
    for i in range(len(image)):
        for j in range(len(image[0])):
            if image[i][j] == 0 or (i, j) in seen:
                continue
            count += 1
            seen.add((i, j))
            stack = [(i, j)]
            while stack:
                x, y = stack.pop()
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        if ways == 4 and dx != 0 and dy != 0:
                            continue
                        a, b = x + dx, y + dy
                        if 0 <= a < len(image) and 0 <= b < len(image[0]):
                            if image[a][b] == 1 and (a, b) not in seen:
                                seen.add((a, b))
                                stack.append((a, b))
    return count`,
    main: r`
image = read_image()
print(components(image, 4), components(image, 8))`,
    tests: [SPOTS, "1 0\n0 1\n\n", "1 1 1\n1 0 1\n1 1 1\n\n", "0 0\n0 0\n\n"],
    hints: ["Go over every pixel. A 1 that hasn't been seen starts a new object.", "From it, spread to every touching 1 with a stack, and mark them as seen.", "With ways = 4, skip a step where both dx and dy change."],
  }),
  py({
    id: "dip-quantize", unit: 1, title: "Keep fewer grey levels", papers: 1,
    ask: "An 8-bit image is to be kept in k bits. Split 0 to 255 into 2^k equal steps, and replace each pixel by the lowest value of its step.",
    top: BOTH,
    stub: r`
def quantize(image, k):
    return image`,
    fn: r`
def quantize(image, k):
    step = 256 // 2 ** k
    return [[v // step * step for v in row] for row in image]`,
    main: r`
image = read_image()
show(quantize(image, int(input())))`,
    tests: ["0 30 70 100\n128 160 200 255\n\n2\n", "0 30 70 100\n128 160 200 255\n\n1\n", "13 14 15 16 17\n\n4\n"],
    hints: ["With k bits there are 2 ** k levels, so a step is 256 // 2 ** k wide.", "v // step is the number of the step. Multiply it back by step for its lowest value."],
    exam: "With few levels, smooth areas break into bands. That is false contouring.",
  }),
  py({
    id: "dip-hsi", unit: 1, title: "RGB to HSI", papers: 2,
    ask: "R, G and B are between 0 and 1. Return the hue in degrees, the saturation and the intensity. Take the hue and the saturation as 0 when they have no meaning.",
    top: "from math import acos, degrees, sqrt",
    stub: r`
def hsi(R, G, B):
    return 0, 0, 0`,
    fn: r`
def hsi(R, G, B):
    total = R + G + B
    I = total / 3
    if total == 0:
        return 0, 0, 0
    S = 1 - 3 * min(R, G, B) / total
    top = ((R - G) + (R - B)) / 2
    bottom = sqrt((R - G) ** 2 + (R - B) * (G - B))
    if bottom < 1e-9:
        return 0, 0, I
    angle = degrees(acos(max(-1, min(1, top / bottom))))
    H = angle if B <= G else 360 - angle
    return H, S, I`,
    main: r`
R, G, B = map(float, input().split())
H, S, I = hsi(R, G, B)
print(f"{H:.2f} {S:.3f} {I:.3f}")`,
    tests: ["0.6 0.3 0.1\n", "1 0 0\n", "0.2 0.4 0.8\n", "0.5 0.5 0.5\n", "0 0 0\n"],
    hints: ["I is the average of the three. S is 1 - 3 min(R, G, B) / (R + G + B).", "The angle is acos( ((R - G) + (R - B)) / 2 over sqrt((R - G)² + (R - B)(G - B)) ).", "When B is more than G, the hue is 360 minus the angle. A grey has no hue: the bottom line is 0."],
    exam: "Write the three formulae, then say why HSI is used: it keeps the colour apart from the brightness.",
  }),
  py({
    id: "dip-dft", unit: 1, title: "Discrete Fourier transform",
    ask: "Return the DFT of the list f as complex numbers: F(u) is the sum of f(x) times e^(-j 2π u x / N).",
    top: "from cmath import exp, pi",
    stub: r`
def dft(f):
    # 1j is Python's j
    return [0j for _ in f]`,
    fn: r`
def dft(f):
    # 1j is Python's j
    N = len(f)
    return [sum(f[x] * exp(-2j * pi * u * x / N) for x in range(N)) for u in range(N)]`,
    main: r`
f = list(map(float, input().split()))
for F in dft(f):
    print(f"{F.real + 0:.2f} {F.imag + 0:.2f}".replace("-0.00", "0.00"))`,
    tests: ["1 2 3 4\n", "1 0 0 0\n", "1 1 1 1\n", "2 3 4 4\n", "1 2 3\n"],
    hints: ["Two loops: one over u, and inside it a sum over x.", "exp(-2j * pi * u * x / N) is the factor that f[x] is multiplied by.", "F(0) is the sum of the list. Check that first."],
  }),
  // Unit 2
  py({
    id: "dip-points", unit: 2, title: "Negative, log and power-law", papers: 4,
    ask: "The levels run from 0 to L - 1. Return s for the pixel r under each transformation: the negative, the log with c chosen so that L - 1 stays L - 1, and the power law on r / (L - 1), scaled back.",
    top: "from math import log",
    stub: r`
def transforms(r, L, gamma):
    return 0, 0, 0`,
    fn: r`
def transforms(r, L, gamma):
    top = L - 1
    negative = top - r
    c = top / log(1 + top)
    logged = c * log(1 + r)
    power = top * (r / top) ** gamma
    return negative, logged, power`,
    main: r`
L, gamma = input().split()
for r in map(int, input().split()):
    n, l, p = transforms(r, int(L), float(gamma))
    print(r, n, f"{l:.2f} {p:.2f}")`,
    tests: ["256 0.5\n0 10 64 128 255\n", "256 2.2\n0 10 64 128 255\n", "8 0.4\n1 3 7\n"],
    hints: ["The negative is (L - 1) - r.", "For the log, s = c log(1 + r), and c is (L - 1) / log(L).", "For the power law, divide r by L - 1 first, raise it to gamma, and multiply by L - 1."],
    exam: "A gamma below 1 brightens the dark levels, and one above 1 darkens them. The log does the same job as a small gamma.",
  }),
  py({
    id: "dip-stretch", unit: 2, title: "Contrast stretching", papers: 4,
    ask: "Stretch the image so that its darkest pixel becomes 0 and its brightest becomes L - 1, with the rest in proportion. Round halves up. An image of one level stays as it is.",
    top: BOTH,
    stub: r`
def stretch(image, L):
    return image`,
    fn: r`
def stretch(image, L):
    low = min(min(row) for row in image)
    high = max(max(row) for row in image)
    if low == high:
        return image
    return [[int((v - low) / (high - low) * (L - 1) + 0.5) for v in row] for row in image]`,
    main: r`
image = read_image()
show(stretch(image, int(input())))`,
    tests: ["50 60 70\n80 90 100\n\n256\n", "2 3\n4 5\n\n8\n", "7 7\n7 7\n\n256\n"],
    hints: ["Find the smallest and the largest value first.", "(v - low) / (high - low) runs from 0 to 1. Multiply it by L - 1.", "int(x + 0.5) rounds halves up. Python's round() doesn't."],
  }),
  py({
    id: "dip-histeq", unit: 2, title: "Histogram equalization", papers: 5,
    ask: "counts[r] is the number of pixels at level r, and there are L levels. Return the new level of each: (L - 1) times the running total of the probabilities, with halves rounded up.",
    stub: r`
def equalize(counts):
    L = len(counts)
    return list(range(L))`,
    fn: r`
def equalize(counts):
    L = len(counts)
    total = sum(counts)
    levels = []
    running = 0
    for c in counts:
        running += c
        levels.append(int((L - 1) * running / total + 0.5))
    return levels`,
    main: r`
counts = list(map(int, input().split()))
levels = equalize(counts)
print(*levels)
new = [0] * len(counts)
for r, s in enumerate(levels):
    new[s] += counts[r]
print(*new)`,
    tests: ["790 1023 850 656 329 245 122 81\n", "0 11 8 2 0 4 0 0\n", "8 4 2 2\n", "900 870 760 680 400 300 120 66\n"],
    hints: ["Keep a running total of the counts as you go up the levels.", "The CDF is running / total, and s is (L - 1) times that.", "Several old levels can land on one new level. Their pixels are added."],
    exam: "Draw the table: r, n, PDF, CDF, (L − 1) × CDF, rounded. Then add the counts that share a new level.",
  }),
  py({
    id: "dip-match", unit: 2, title: "Histogram specification", papers: 2,
    ask: "Map each level of the source to a level of the target. Equalize both, then send r to the first level z whose value G(z) is at least s(r).",
    top: r`
def equalize(counts):
    total = sum(counts)
    levels = []
    running = 0
    for c in counts:
        running += c
        levels.append(int((len(counts) - 1) * running / total + 0.5))
    return levels`,
    stub: r`
def match(source, target):
    s = equalize(source)
    G = equalize(target)
    return s`,
    fn: r`
def match(source, target):
    s = equalize(source)
    G = equalize(target)
    result = []
    for v in s:
        z = 0
        while G[z] < v:
            z += 1
        result.append(z)
    return result`,
    main: r`
source = list(map(int, input().split()))
target = list(map(int, input().split()))
print(*match(source, target))`,
    tests: ["8 10 10 2 12 16 4 2\n0 0 0 0 20 20 16 8\n", "790 1023 850 656 329 245 122 81\n0 0 0 614 819 1230 819 614\n", "4 4 4 4\n4 4 4 4\n"],
    hints: ["equalize() is given. Use it on both histograms.", "For each s, start at z = 0 and go up while G[z] is less than s.", "The last G is always L - 1, so the search always ends."],
    exam: "Show two tables, r → s and z → G(z), and then join them. Some books take the nearest G(z) instead of the first one that is large enough, so say which rule you use.",
  }),
  py({
    id: "dip-mean", unit: 2, title: "Averaging and weighted averaging", papers: 3,
    ask: "Replace each pixel by the sum of its 3 × 3 window times the mask, over the sum of the mask. Round halves up. Leave the pixels on the border as they are.",
    top: BOTH,
    stub: r`
def smooth(image, mask):
    result = [row[:] for row in image]
    return result`,
    fn: r`
def smooth(image, mask):
    result = [row[:] for row in image]
    weight = sum(sum(row) for row in mask)
    for i in range(1, len(image) - 1):
        for j in range(1, len(image[0]) - 1):
            total = 0
            for a in range(3):
                for b in range(3):
                    total += mask[a][b] * image[i - 1 + a][j - 1 + b]
            result[i][j] = int(total / weight + 0.5)
    return result`,
    main: r`
image = read_image()
show(smooth(image, [[1, 1, 1], [1, 1, 1], [1, 1, 1]]))
print()
show(smooth(image, [[1, 2, 1], [2, 4, 2], [1, 2, 1]]))`,
    tests: [NOISY, EDGE, "10 20 30\n20 40 60\n30 60 90\n\n"],
    hints: ["Read from image and write to result. If you write into image, later windows use changed pixels.", "The window's top left pixel is (i - 1, j - 1).", "Divide by the sum of the mask: 9 for the box, 16 for the weighted mask."],
    exam: "The weighted mask blurs less, because the centre counts most.",
  }),
  py({
    id: "dip-median", unit: 2, title: "Median filter", papers: 4,
    ask: "Replace each pixel by the median of its 3 × 3 window. Leave the pixels on the border as they are.",
    top: BOTH,
    stub: r`
def median(image):
    result = [row[:] for row in image]
    return result`,
    fn: r`
def median(image):
    result = [row[:] for row in image]
    for i in range(1, len(image) - 1):
        for j in range(1, len(image[0]) - 1):
            window = []
            for a in range(i - 1, i + 2):
                window += image[a][j - 1:j + 2]
            result[i][j] = sorted(window)[4]
    return result`,
    main: "show(median(read_image()))",
    tests: [NOISY, EDGE, "12 15 200\n14 13 16\n11 250 10\n\n"],
    hints: ["Collect the nine values in a list, sort it, and take the middle one.", "Places start at 0, so the fifth of nine is place 4."],
    exam: "The median removes salt-and-pepper noise and keeps edges, because one extreme value can't move the middle of nine.",
  }),
  py({
    id: "dip-laplacian", unit: 2, title: "Sharpen with the Laplacian", papers: 1,
    ask: "Use the mask 0 1 0 / 1 -4 1 / 0 1 0. Return the image minus its Laplacian, kept between 0 and 255. Leave the pixels on the border as they are.",
    top: BOTH,
    stub: r`
def sharpen(image):
    result = [row[:] for row in image]
    return result`,
    fn: r`
def sharpen(image):
    result = [row[:] for row in image]
    for i in range(1, len(image) - 1):
        for j in range(1, len(image[0]) - 1):
            around = image[i - 1][j] + image[i + 1][j] + image[i][j - 1] + image[i][j + 1]
            laplacian = around - 4 * image[i][j]
            result[i][j] = max(0, min(255, image[i][j] - laplacian))
    return result`,
    main: "show(sharpen(read_image()))",
    tests: [EDGE, RAMP, NOISY],
    hints: ["The Laplacian adds the four neighbours and takes away four times the centre.", "The centre of this mask is negative, so the Laplacian is subtracted.", "max(0, min(255, v)) keeps v in range."],
    exam: "If the centre of the mask is +4 or +8, add the Laplacian instead of subtracting it.",
  }),
  py({
    id: "dip-sobel", unit: 2, title: "Gradient with Sobel masks", papers: 1,
    ask: "gx uses the mask -1 -2 -1 / 0 0 0 / 1 2 1 (bottom row minus top row), and gy uses -1 0 1 / -2 0 2 / -1 0 1. Return |gx| + |gy| for every pixel that isn't on the border.",
    top: BOTH,
    stub: r`
def gradient(image):
    result = []
    return result`,
    fn: r`
def gradient(image):
    result = []
    for i in range(1, len(image) - 1):
        row = []
        for j in range(1, len(image[0]) - 1):
            up, mid, down = image[i - 1], image[i], image[i + 1]
            gx = (down[j - 1] + 2 * down[j] + down[j + 1]) - (up[j - 1] + 2 * up[j] + up[j + 1])
            gy = (up[j + 1] + 2 * mid[j + 1] + down[j + 1]) - (up[j - 1] + 2 * mid[j - 1] + down[j - 1])
            row.append(abs(gx) + abs(gy))
        result.append(row)
    return result`,
    main: "show(gradient(read_image()))",
    tests: [EDGE, RAMP, "5 5 5\n5 5 5\n5 5 5\n\n"],
    hints: ["gx is a weighted sum of the row below minus that of the row above.", "gy is the same with columns: the right one minus the left one.", "A flat area must give 0."],
  }),
  // Unit 3
  py({
    id: "dip-means", unit: 3, title: "The four mean filters",
    ask: "Return the arithmetic, geometric and harmonic means of a window, and the contraharmonic mean of order Q: the sum of g^(Q+1) over the sum of g^Q. No pixel is 0.",
    stub: r`
def means(window, Q):
    return 0, 0, 0, 0`,
    fn: r`
def means(window, Q):
    n = len(window)
    arithmetic = sum(window) / n
    product = 1
    for g in window:
        product *= g
    geometric = product ** (1 / n)
    harmonic = n / sum(1 / g for g in window)
    contra = sum(g ** (Q + 1) for g in window) / sum(g ** Q for g in window)
    return arithmetic, geometric, harmonic, contra`,
    main: r`
window = list(map(float, input().split()))
Q = float(input())
print(*[f"{m:.2f}" for m in means(window, Q)])`,
    tests: ["10 12 11 10 200 12 11 13 10\n-1.5\n", "10 12 11 10 200 12 11 13 10\n1.5\n", "4 4 4 4\n1\n", "2 8 4 4\n-1\n"],
    hints: ["Geometric: multiply them all, then take the root of order n, which is ** (1 / n).", "Harmonic: n over the sum of 1 / g.", "Q = 0 gives the arithmetic mean, and Q = -1 the harmonic one. Use that to check yours."],
    exam: "A positive Q removes pepper noise and a negative Q removes salt. One Q can't do both.",
  }),
  py({
    id: "dip-order", unit: 3, title: "Order-statistics filters", papers: 4,
    ask: "Return the median, max, min and midpoint of the window, and the alpha-trimmed mean: drop the d / 2 smallest and the d / 2 largest values and average the rest. d is even.",
    stub: r`
def order_filters(window, d):
    return 0, 0, 0, 0, 0`,
    fn: r`
def order_filters(window, d):
    a = sorted(window)
    n = len(a)
    median = a[n // 2]
    midpoint = (a[0] + a[-1]) / 2
    kept = a[d // 2:n - d // 2]
    trimmed = sum(kept) / len(kept)
    return median, a[-1], a[0], midpoint, trimmed`,
    main: r`
window = list(map(int, input().split()))
median, high, low, midpoint, trimmed = order_filters(window, int(input()))
print(median, high, low)
print(f"{midpoint:.2f} {trimmed:.2f}")`,
    tests: ["12 15 200 14 13 16 11 250 10\n4\n", "12 15 200 14 13 16 11 250 10\n0\n", "3 1 2\n2\n", "10 20 30 20 40 60 30 60 90\n2\n"],
    hints: ["Sort once. Everything asked for is then at a known place.", "The kept values are a[d // 2 : n - d // 2].", "With d = 0 the trimmed mean is the ordinary mean."],
  }),
  py({
    id: "dip-adaptive", unit: 3, title: "Adaptive median filter", papers: 1,
    ask: "Filter the pixel (i, j). Start with a 3 × 3 window. If its median is strictly between its min and its max, stop growing: return the pixel itself if it too is strictly between them, and the median if not. Otherwise grow the window by 2. When it would pass S, or leave the image, return the last median.",
    top: IMAGE,
    stub: r`
def adaptive(image, i, j, S):
    return image[i][j]`,
    fn: r`
def adaptive(image, i, j, S):
    reach = 1
    while True:
        window = []
        for a in range(i - reach, i + reach + 1):
            window += image[a][j - reach:j + reach + 1]
        window.sort()
        low, high = window[0], window[-1]
        median = window[len(window) // 2]
        if low < median < high:
            if low < image[i][j] < high:
                return image[i][j]
            return median
        reach += 1
        fits = min(i, j) >= reach and i + reach < len(image) and j + reach < len(image[0])
        if 2 * reach + 1 > S or not fits:
            return median`,
    main: r`
image = read_image()
S = int(input())
c = len(image) // 2
print(adaptive(image, c, c, S))`,
    tests: ["10 11 12 10 11\n12 255 255 255 10\n11 255 255 13 12\n10 12 255 11 10\n11 10 12 13 10\n\n5\n", "10 12 11\n13 255 12\n11 10 12\n\n7\n", "10 12 11\n13 12 14\n11 10 12\n\n3\n", "0 0 0\n0 0 9\n0 0 0\n\n3\n"],
    hints: ["Level A asks whether the median is an extreme value. Level B asks the same of the pixel.", "reach is how far the window goes on each side: 1 for 3 × 3, 2 for 5 × 5.", "Return the pixel itself whenever it isn't an extreme value. That is what keeps detail."],
  }),
  py({
    id: "dip-wiener", unit: 3, title: "Inverse and Wiener filters", papers: 7,
    ask: "At each frequency the blurred image has G and the blur has H, both real. Return the inverse filter's estimate G / H, and the Wiener filter's: H / (H² + K) times G. Print \"inf\" for the inverse filter where H is 0.",
    stub: r`
def restore(G, H, K):
    # one frequency
    return None, 0`,
    fn: r`
def restore(G, H, K):
    # one frequency
    inverse = None if H == 0 else G / H
    wiener = H / (H * H + K) * G
    return inverse, wiener`,
    main: r`
K = float(input())
Gs = list(map(float, input().split()))
Hs = list(map(float, input().split()))
for G, H in zip(Gs, Hs):
    inverse, wiener = restore(G, H, K)
    print("inf" if inverse is None else f"{inverse:.2f}", f"{wiener:.2f}")`,
    tests: ["0.01\n100 42 11 3\n1 0.5 0.1 0.01\n", "0.05\n80 30 5\n1 0.4 0\n", "0.0001\n9 9\n0.9 0.3\n"],
    hints: ["Both filters use one frequency at a time.", "Where H is small, G is mostly noise, and dividing by H makes that noise huge.", "K stands for the ratio of the noise's power to the image's. With K = 0 the two filters agree."],
    exam: "State the full filter with the conjugate, F̂ = [ H* / (|H|² + Sη/Sf) ] G, and then say what K replaces.",
  }),
  // Unit 4
  py({
    id: "dip-region", unit: 4, title: "Pick a region by growing it", papers: 2,
    ask: "Grow a region from the seed. A 4-neighbour of the region joins it if its value is within T of the seed's value. Return the mask: 1 inside the region and 0 outside.",
    top: BOTH,
    stub: r`
def grow(image, x, y, T):
    mask = [[0] * len(image[0]) for _ in image]
    return mask`,
    fn: r`
def grow(image, x, y, T):
    mask = [[0] * len(image[0]) for _ in image]
    seed = image[x][y]
    mask[x][y] = 1
    stack = [(x, y)]
    while stack:
        i, j = stack.pop()
        for a, b in [(i - 1, j), (i + 1, j), (i, j - 1), (i, j + 1)]:
            if 0 <= a < len(image) and 0 <= b < len(image[0]) and mask[a][b] == 0:
                if abs(image[a][b] - seed) <= T:
                    mask[a][b] = 1
                    stack.append((a, b))
    return mask`,
    main: r`
image = read_image()
x, y, T = map(int, input().split())
show(grow(image, x, y, T))`,
    tests: ["10 11 50 52\n12 10 51 11\n49 12 13 50\n50 51 12 10\n\n0 0 3\n", "10 11 50 52\n12 10 51 11\n49 12 13 50\n50 51 12 10\n\n0 2 3\n", EDGE + "0 0 100\n"],
    hints: ["This is a search from the seed, with a stack or a queue.", "Compare with the seed's value, not with the neighbour you came from.", "Mark a pixel when it is added, so that it is added once."],
  }),
  py({
    id: "dip-lbp", unit: 4, title: "Local binary pattern", papers: 3,
    ask: "Compare the eight neighbours with the centre: 1 if a neighbour is at least the centre, 0 if not. Read them clockwise from the top left as an 8-bit number, highest bit first. Return the bits and the number.",
    top: IMAGE,
    stub: r`
def lbp(w):
    # w is 3 x 3
    return "00000000", 0`,
    fn: r`
def lbp(w):
    # w is 3 x 3
    ring = [w[0][0], w[0][1], w[0][2], w[1][2], w[2][2], w[2][1], w[2][0], w[1][0]]
    bits = "".join("1" if v >= w[1][1] else "0" for v in ring)
    return bits, int(bits, 2)`,
    main: "print(*lbp(read_image()))",
    tests: ["94 51 43\n105 54 40\n82 66 48\n\n", "45 52 48\n53 50 49\n47 51 50\n\n", "5 5 5\n5 5 5\n5 5 5\n\n", "1 2 3\n8 9 4\n7 6 5\n\n"],
    hints: ["Clockwise from the top left: the top row, right side, bottom row backwards, left side.", "int(bits, 2) reads a string of bits as a number."],
    exam: "Books start at different neighbours. Write down where you start and which way you go.",
  }),
  py({
    id: "dip-glcm", unit: 4, title: "Grey-level co-occurrence matrix", papers: 1,
    ask: "Count how often level i has level j just to its right. Return the L × L table of counts. Below it, print the contrast (the sum of (i - j)² p) and the energy (the sum of p²), where p is a count over the total.",
    top: BOTH,
    stub: r`
def glcm(image, L):
    table = [[0] * L for _ in range(L)]
    return table

def contrast_energy(table):
    return 0, 0`,
    fn: r`
def glcm(image, L):
    table = [[0] * L for _ in range(L)]
    for row in image:
        for a, b in zip(row, row[1:]):
            table[a][b] += 1
    return table

def contrast_energy(table):
    total = sum(sum(row) for row in table)
    contrast = energy = 0
    for i, row in enumerate(table):
        for j, n in enumerate(row):
            p = n / total
            contrast += (i - j) ** 2 * p
            energy += p * p
    return contrast, energy`,
    main: r`
image = read_image()
table = glcm(image, int(input()))
show(table)
contrast, energy = contrast_energy(table)
print(f"{contrast:.3f} {energy:.3f}")`,
    tests: ["0 0 1 1\n0 0 1 1\n0 2 2 2\n2 2 3 3\n\n4\n", "0 1 0 1\n1 0 1 0\n\n2\n", "2 2 2\n2 2 2\n\n3\n"],
    hints: ["Every pixel but the last of a row has a neighbour on its right.", "table[a][b] += 1 for a pixel a followed by b.", "An image of one level has contrast 0 and energy 1."],
  }),
  py({
    id: "dip-huffman", unit: 4, title: "Huffman coding: length, entropy, efficiency", papers: 4,
    ask: "Return the average code length in bits per symbol. When two symbols are joined, every symbol under them gets one more bit, so the average grows by their joint probability. The program then prints the entropy and the efficiency.",
    top: "from heapq import heapify, heappop, heappush\nfrom math import log2",
    stub: r`
def average_length(p):
    heap = list(p)
    heapify(heap)
    return 1`,
    fn: r`
def average_length(p):
    heap = list(p)
    heapify(heap)
    total = 0
    while len(heap) > 1:
        joined = heappop(heap) + heappop(heap)
        total += joined
        heappush(heap, joined)
    return total`,
    main: r`
p = list(map(float, input().split()))
L = average_length(p)
H = -sum(x * log2(x) for x in p if x > 0)
print(f"{L:.3f} {H:.3f} {100 * H / L:.2f}%")`,
    tests: ["0.4 0.2 0.2 0.1 0.1\n", "0.4 0.1 0.1 0.1 0.3\n", "0.1 0.4 0.06 0.1 0.04 0.3\n", "0.5 0.25 0.125 0.125\n"],
    hints: ["Take the two smallest, add them, and put the sum back.", "Add each joint probability to the total. The last one is always 1.", "For probabilities ½, ¼, ⅛, ⅛ the average length equals the entropy, 1.75."],
    exam: "Ties can give different codes, but the average length is the same. Draw the tree and state which way ties went.",
  }),
  py({
    id: "dip-runs", unit: 4, title: "Run-length coding", papers: 1,
    ask: "Write encode, which turns a row into (value, length) pairs, and decode, which turns them back.",
    stub: r`
def encode(row):
    return []

def decode(pairs):
    return []`,
    fn: r`
def encode(row):
    pairs = []
    for v in row:
        if pairs and pairs[-1][0] == v:
            pairs[-1] = (v, pairs[-1][1] + 1)
        else:
            pairs.append((v, 1))
    return pairs

def decode(pairs):
    row = []
    for v, n in pairs:
        row += [v] * n
    return row`,
    main: r`
row = list(map(int, input().split()))
pairs = encode(row)
print(*[f"({v},{n})" for v, n in pairs])
print("Same" if decode(pairs) == row else "Different")`,
    tests: ["5 5 5 5 0 0 7 7 7 1\n", "1 1 1 1 1 1 1 1\n", "1 2 3 4\n", "9\n"],
    hints: ["Look at the last pair. If its value is the same, make it one longer.", "[v] * n is a list of n copies of v."],
    exam: "Say when it fails too: a row with no repeats gets longer, not shorter.",
  }),
  py({
    id: "dip-arithmetic", unit: 4, title: "Arithmetic coding", papers: 1,
    ask: "Return the low and high ends of the interval for the message. The symbols share 0 to 1 in the order they are given.",
    stub: r`
def encode(message, symbols, p):
    low, high = 0, 1
    return low, high`,
    fn: r`
def encode(message, symbols, p):
    low, high = 0, 1
    start = {}
    running = 0
    for s, x in zip(symbols, p):
        start[s] = (running, running + x)
        running += x
    for s in message:
        width = high - low
        a, b = start[s]
        low, high = low + width * a, low + width * b
    return low, high`,
    main: r`
message = input().strip()
symbols = input().split()
p = list(map(float, input().split()))
low, high = encode(message, symbols, p)
print(f"{100000 * low:.2f} {100000 * high:.2f}")`,
    tests: ["spent\ns e p n t\n0.3 0.3 0.2 0.1 0.1\n", "aab\na b\n0.8 0.2\n", "b\na b c\n0.5 0.3 0.2\n"],
    hints: ["Give each symbol its own part of 0 to 1 first: [0, 0.3), [0.3, 0.6) and so on.", "For each symbol of the message, keep only its part of the interval you have.", "Both new ends are measured from the old low. The program prints them times 100000."],
  }),
  py({
    id: "dip-bitplane", unit: 4, title: "Bit-plane slicing",
    ask: "Return bit plane k of an 8-bit image, as 0s and 1s. Plane 0 holds the lowest bit of each pixel, and plane 7 the highest.",
    top: BOTH,
    stub: r`
def plane(image, k):
    return image`,
    fn: r`
def plane(image, k):
    return [[(v >> k) & 1 for v in row] for row in image]`,
    main: r`
image = read_image()
for k in map(int, input().split()):
    print("plane", k)
    show(plane(image, k))`,
    tests: ["178 135\n77 255\n\n7 0\n", "178 135\n77 255\n\n6 5 4\n", "0 1 2 3\n\n0 1\n"],
    hints: ["v >> k moves bit k to the end.", "& 1 keeps only that last bit."],
    exam: "The top planes hold most of what can be seen. The low planes look like noise, which is why they can be dropped.",
  }),
  py({
    id: "dip-predict", unit: 4, title: "Lossless predictive coding",
    ask: "Each pixel is predicted to be the same as the one before it. Write errors, which returns the first pixel and then each pixel minus its prediction, and restore, which gives the row back.",
    stub: r`
def errors(row):
    return row

def restore(e):
    return []`,
    fn: r`
def errors(row):
    return [row[0]] + [b - a for a, b in zip(row, row[1:])]

def restore(e):
    row = [e[0]]
    for d in e[1:]:
        row.append(row[-1] + d)
    return row`,
    main: r`
row = list(map(int, input().split()))
e = errors(row)
print(*e)
print("Same" if restore(e) == row else "Different")`,
    tests: ["100 102 103 103 101 100\n", "10 10 10 60 60\n", "7\n"],
    hints: ["zip(row, row[1:]) gives each pixel with the one after it.", "To restore, add each error to the last pixel you have."],
    exam: "The errors are small and bunch around 0, so their entropy is lower. That is where the compression comes from.",
  }),
  // Unit 5
  py({
    id: "dip-harris", unit: 5, title: "Harris corner response", papers: 1,
    ask: "Ix and Iy hold the gradients in a window. Add up Ix², Iy² and Ix·Iy to make M, and return R = det(M) - k·trace(M)². The program calls it a corner, an edge or flat.",
    stub: r`
def response(Ix, Iy, k):
    return 0`,
    fn: r`
def response(Ix, Iy, k):
    a = sum(x * x for x in Ix)
    b = sum(y * y for y in Iy)
    c = sum(x * y for x, y in zip(Ix, Iy))
    return a * b - c * c - k * (a + b) ** 2`,
    main: r`
Ix = list(map(float, input().split()))
Iy = list(map(float, input().split()))
R = response(Ix, Iy, 0.04)
print(f"{R:.2f}", "corner" if R > 10 else "edge" if R < -10 else "flat")`,
    tests: ["5 5 0 0 5 5\n0 0 6 6 6 6\n", "9 9 9 9 9 9\n0 0 0 0 0 0\n", "0 1 0 0 1 0\n0 0 0 1 0 0\n"],
    hints: ["M is [a c; c b], with a the sum of Ix², b of Iy² and c of Ix·Iy.", "det(M) = ab - c², and trace(M) = a + b."],
    exam: "Two large eigenvalues of M mean a corner, one large and one small an edge, and two small a flat area. R says the same without finding them.",
  }),
  py({
    id: "dip-pca", unit: 5, title: "PCA on two features", papers: 4,
    ask: "Return the covariance matrix's entries (divide by n - 1) and its two eigenvalues, largest first. The program prints how much of the variance the first component keeps.",
    top: "from math import sqrt",
    stub: r`
def covariance(X, Y):
    # return var(X), cov(X, Y), var(Y)
    return 0, 0, 0

def eigenvalues(a, b, d):
    # of the matrix [a b; b d]
    return 1, 0`,
    fn: r`
def covariance(X, Y):
    # return var(X), cov(X, Y), var(Y)
    n = len(X)
    mx, my = sum(X) / n, sum(Y) / n
    a = sum((x - mx) ** 2 for x in X) / (n - 1)
    b = sum((x - mx) * (y - my) for x, y in zip(X, Y)) / (n - 1)
    d = sum((y - my) ** 2 for y in Y) / (n - 1)
    return a, b, d

def eigenvalues(a, b, d):
    # of the matrix [a b; b d]
    root = sqrt((a - d) ** 2 + 4 * b * b)
    return (a + d + root) / 2, (a + d - root) / 2`,
    main: r`
X = list(map(float, input().split()))
Y = list(map(float, input().split()))
a, b, d = covariance(X, Y)
print(f"{a:.3f} {b:.3f} {d:.3f}")
big, small = eigenvalues(a, b, d)
print(f"{big:.3f} {small + 0:.3f} {100 * big / (big + small):.1f}%".replace("-0.000", "0.000"))`,
    tests: ["2 3 4 5\n4 6 8 10\n", "4 8 13 7\n11 4 5 14\n", "1 2 3 4\n2 1 4 3\n"],
    hints: ["Take the mean from each feature first.", "λ² - (a + d)λ + (ad - b²) = 0. The formula for a quadratic gives both roots.", "The two eigenvalues add up to var(X) + var(Y). Use that to check."],
    exam: "The steps are mean, covariance, eigenvalues, the eigenvector of the largest, and the projection onto it.",
  }),
  py({
    id: "dip-lda", unit: 5, title: "LDA's direction for two classes", papers: 1,
    ask: "Each class is a list of (x, y) points. Add the two scatter matrices to get S, and return w = S⁻¹ (m1 - m2), scaled so that its larger entry has size 1.",
    top: r`
def read_points():
    v = list(map(float, input().split()))
    return list(zip(v[::2], v[1::2]))`,
    stub: r`
def scatter(points):
    # return the mean (mx, my) and the sums a, b, d of the matrix [a b; b d]
    return (0, 0), (0, 0, 0)

def direction(first, second):
    return 1, 0`,
    fn: r`
def scatter(points):
    # return the mean (mx, my) and the sums a, b, d of the matrix [a b; b d]
    n = len(points)
    mx = sum(x for x, y in points) / n
    my = sum(y for x, y in points) / n
    a = sum((x - mx) ** 2 for x, y in points)
    b = sum((x - mx) * (y - my) for x, y in points)
    d = sum((y - my) ** 2 for x, y in points)
    return (mx, my), (a, b, d)

def direction(first, second):
    m1, s1 = scatter(first)
    m2, s2 = scatter(second)
    a, b, d = [p + q for p, q in zip(s1, s2)]
    det = a * d - b * b
    dx, dy = m1[0] - m2[0], m1[1] - m2[1]
    w = ((d * dx - b * dy) / det, (a * dy - b * dx) / det)
    size = max(abs(w[0]), abs(w[1]))
    return w[0] / size, w[1] / size`,
    main: r`
first, second = read_points(), read_points()
print(*[f"{v:.3f}" for v in direction(first, second)])`,
    tests: ["4 2 2 4 2 3 3 6 4 4\n9 10 6 8 9 5 8 7 10 8\n", "1 1 2 1 1 2\n5 5 6 5 5 6\n", "1 2 2 3 3 3 4 5\n1 0 2 1 3 1 4 3\n"],
    hints: ["Scatter is the covariance without the division.", "The inverse of [a b; b d] is [d -b; -b a] / (ad - b²).", "Only the direction matters, so divide both entries by the larger size."],
    exam: "PCA keeps the direction with the most spread and ignores the classes. LDA keeps the one that parts the classes best.",
  }),
  py({
    id: "dip-svm", unit: 5, title: "Classify with a trained SVM", papers: 3,
    ask: "The SVM has learnt w and b. Return the class of the point x: 1 if w·x + b is 0 or more, and -1 if not. The program also prints the width of the margin, 2 / |w|.",
    top: "from math import sqrt",
    stub: r`
def classify(w, b, x):
    return 0

def margin(w):
    return 0`,
    fn: r`
def classify(w, b, x):
    score = sum(wi * xi for wi, xi in zip(w, x)) + b
    return 1 if score >= 0 else -1

def margin(w):
    return 2 / sqrt(sum(wi * wi for wi in w))`,
    main: r`
*w, b = map(float, input().split())
print(f"{margin(w):.3f}")
while True:
    x = list(map(float, input().split()))
    if not x:
        break
    print(classify(w, b, x))`,
    tests: ["1 1 -3\n1 1\n3 2\n2 1\n0 0\n\n", "0.5 0.5 -2\n1 1\n4 4\n2 2\n\n", "0 2 -4\n5 1\n5 3\n\n"],
    hints: ["w·x multiplies matching entries and adds them.", "|w| is the square root of the sum of the squares of w."],
    exam: "Training picks the w that makes 2 / |w| largest while every point stays on its own side. Only the support vectors decide it.",
  }),
  py({
    id: "dip-backprop", unit: 5, title: "Train one neuron", papers: 1,
    ask: "A neuron gives o = sigmoid(w·x + b), and its error is ½(t - o)². Do one step of gradient descent on one example, with learning rate r, and return the new w and b.",
    top: "from math import exp",
    stub: r`
def output(w, b, x):
    return 0

def step(w, b, x, t, r):
    return w, b`,
    fn: r`
def output(w, b, x):
    net = sum(wi * xi for wi, xi in zip(w, x)) + b
    return 1 / (1 + exp(-net))

def step(w, b, x, t, r):
    o = output(w, b, x)
    delta = (t - o) * o * (1 - o)
    return [wi + r * delta * xi for wi, xi in zip(w, x)], b + r * delta`,
    main: r`
*w, b = map(float, input().split())
*x, t = map(float, input().split())
r, times = input().split()
print(f"{output(w, b, x):.4f}")
for _ in range(int(times)):
    w, b = step(w, b, x, t, float(r))
print(*[f"{v:.4f}" for v in w], f"{b:.4f}")
print(f"{output(w, b, x):.4f}")`,
    tests: ["0.4 0.6 0.1\n1 0.5 1\n0.5 1\n", "0.4 0.6 0.1\n1 0.5 0\n0.5 100\n", "0 0 0 0\n1 2 3 1\n1 10\n"],
    hints: ["The slope of the sigmoid is o(1 - o).", "delta = (t - o) · o · (1 - o). Every weight moves by r · delta · its input.", "Work out delta once, before any weight changes."],
  }),
  py({
    id: "dip-conv", unit: 5, title: "A CNN's convolution, ReLU and pooling", papers: 6,
    ask: "Write the three layers. convolve slides the filter with stride 1 and no padding, relu turns negatives into 0, and pool takes the max of each 2 × 2 block.",
    top: BOTH,
    stub: r`
def convolve(image, f):
    return image

def relu(image):
    return image

def pool(image):
    return image`,
    fn: r`
def convolve(image, f):
    n = len(f)
    result = []
    for i in range(len(image) - n + 1):
        row = []
        for j in range(len(image[0]) - n + 1):
            row.append(sum(f[a][b] * image[i + a][j + b] for a in range(n) for b in range(n)))
        result.append(row)
    return result

def relu(image):
    return [[max(0, v) for v in row] for row in image]

def pool(image):
    result = []
    for i in range(0, len(image) - 1, 2):
        row = []
        for j in range(0, len(image[0]) - 1, 2):
            row.append(max(image[i][j], image[i][j + 1], image[i + 1][j], image[i + 1][j + 1]))
        result.append(row)
    return result`,
    main: r`
image = read_image()
f = read_image()
c = convolve(image, f)
show(c)
print()
show(pool(relu(c)))`,
    tests: ["1 2 0 1 3\n0 1 3 2 1\n2 0 1 0 2\n1 3 2 1 0\n0 1 1 2 3\n\n1 0\n0 -1\n\n", "3 0 1 2 7 4\n1 5 8 9 3 1\n2 7 2 5 1 3\n0 1 3 1 7 8\n4 2 1 6 2 8\n2 4 5 2 3 9\n\n1 0 -1\n1 0 -1\n1 0 -1\n\n"],
    hints: ["An n × n filter on a W × W image gives W - n + 1 places each way.", "A CNN doesn't flip the filter first. It multiplies and adds as it stands.", "pool steps by 2 in both directions."],
    exam: "The output size is (W − F + 2P) / S + 1. Write it for every layer in the diagram.",
  }),
  py({
    id: "dip-iou", unit: 5, title: "IoU and non-max suppression", papers: 1,
    ask: "A box is (x1, y1, x2, y2). Write iou, the overlap of two boxes over the area they cover together. suppress takes (score, box) pairs. It keeps the best score, drops the boxes that overlap it by more than T, and repeats.",
    stub: r`
def iou(a, b):
    return 0

def suppress(found, T):
    return found`,
    fn: r`
def iou(a, b):
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0
    area = lambda c: (c[2] - c[0]) * (c[3] - c[1])
    return w * h / (area(a) + area(b) - w * h)

def suppress(found, T):
    left = sorted(found, reverse=True)
    kept = []
    while left:
        best = left.pop(0)
        kept.append(best)
        left = [f for f in left if iou(best[1], f[1]) <= T]
    return kept`,
    main: r`
T = float(input())
found = []
while True:
    v = input().split()
    if not v:
        break
    found.append((float(v[0]), tuple(map(int, v[1:]))))
print(f"{iou(found[0][1], found[1][1]):.3f}")
for score, box in suppress(found, T):
    print(score, *box)`,
    tests: ["0.5\n0.9 0 0 10 10\n0.8 1 1 11 11\n0.7 20 20 30 30\n0.6 21 20 31 30\n\n", "0.9\n0.9 0 0 10 10\n0.8 1 1 11 11\n\n", "0.5\n0.3 0 0 4 4\n0.9 4 0 8 4\n\n"],
    hints: ["The overlap's width is the smaller right edge minus the larger left edge. If it isn't positive, there is no overlap.", "The two areas together count the overlap twice, so take it away once.", "Sort by score, take the first, and filter the rest against it."],
    exam: "R-CNN proposes about 2,000 regions, so one object is found many times. This step leaves one box for each.",
  }),
];
