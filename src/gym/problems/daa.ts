import type { ProgramProblem } from "../types";

interface Parts extends Omit<ProgramProblem, "lang" | "starter" | "answer"> {
  /** Lines above the function: headers and types. */
  top?: string;
  /** The function with its body left to write. */
  stub: string;
  /** The function, written. */
  fn: string;
  main: string;
}
const IO = "#include <stdio.h>";
const r = String.raw;
const c = ({ top = IO, stub, fn, main, ...p }: Parts): ProgramProblem => {
  const join = (f: string) => `${top.trim()}\n\n${f.trim()}\n\n${main.trim()}\n`;
  return { ...p, lang: "c", starter: join(stub), answer: join(fn) };
};

/** Reads n and n numbers, calls `f`, and prints the array. */
const sortMain = (f: string) => r`
int main() {
    int n, a[100];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    ${f}
    for (int i = 0; i < n; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}`;
const SORTS = ["6\n21 7 12 10 6 16\n", "9\n56 26 93 17 77 31 44 55 20\n", "1\n5\n", "5\n1 2 3 4 5\n", "6\n4 -2 4 0 -9 4\n"];
const arrayMain = (print: string) => r`
int main() {
    int n, a[100];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    ${print}
    return 0;
}`;

export const DAA: ProgramProblem[] = [
  // Unit 1
  c({
    id: "daa-insertion", unit: 1, title: "Insertion sort", lab: 1, papers: 8,
    ask: "Sort n numbers in ascending order with insertion sort.",
    stub: r`
void insertion_sort(int a[], int n) {
    // write this
}`,
    fn: r`
void insertion_sort(int a[], int n) {
    for (int i = 1; i < n; i++) {
        int key = a[i], j = i - 1;
        while (j >= 0 && a[j] > key) {
            a[j + 1] = a[j];
            j--;
        }
        a[j + 1] = key;
    }
}`,
    main: sortMain("insertion_sort(a, n);"),
    tests: SORTS,
    hints: ["The part on the left of i is already sorted. Take a[i] out and call it key.", "Move every bigger number on the left one place right, going from i - 1 down to 0.", "Check j >= 0 before you look at a[j]. The key goes into a[j + 1]."],
    exam: "Best case O(n) when the array is already sorted, worst and average O(n²).",
  }),
  c({
    id: "daa-bubble", unit: 1, title: "Bubble sort", lab: 2,
    ask: "Sort n numbers in ascending order by comparing neighbours. Stop early when a pass makes no swap.",
    stub: r`
void bubble_sort(int a[], int n) {
    // write this
}`,
    fn: r`
void bubble_sort(int a[], int n) {
    for (int i = 0; i < n - 1; i++) {
        int swapped = 0;
        for (int j = 0; j < n - 1 - i; j++)
            if (a[j] > a[j + 1]) {
                int t = a[j];
                a[j] = a[j + 1];
                a[j + 1] = t;
                swapped = 1;
            }
        if (!swapped) break;
    }
}`,
    main: sortMain("bubble_sort(a, n);"),
    tests: SORTS,
    hints: ["One pass compares a[j] with a[j + 1] and swaps them if they are in the wrong order.", "After pass i the last i + 1 places are done, so j only goes up to n - 2 - i.", "Set swapped = 0 before each pass. If it is still 0 after the pass, the array is sorted."],
    exam: "The early stop is what makes the best case O(n). Without it, best and worst are both O(n²).",
  }),
  c({
    id: "daa-linear", unit: 1, title: "Linear search", lab: 3,
    ask: "Return the position of key in the array, counting from 0, or -1 if it isn't there. If it is there twice, return the first.",
    stub: r`
int linear_search(int a[], int n, int key) {
    // write this
    return -1;
}`,
    fn: r`
int linear_search(int a[], int n, int key) {
    for (int i = 0; i < n; i++)
        if (a[i] == key) return i;
    return -1;
}`,
    main: r`
int main() {
    int n, a[100], key;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    scanf("%d", &key);
    printf("%d\n", linear_search(a, n, key));
    return 0;
}`,
    tests: ["6\n65 20 10 55 32 90\n32\n", "6\n65 20 10 55 32 90\n33\n", "5\n7 7 7 7 7\n7\n", "1\n4\n4\n"],
    hints: ["Look at each place from 0 to n - 1.", "Return i as soon as a[i] == key. The return -1 comes after the loop, not inside it."],
    exam: "Best case 1 comparison, worst case n, average about (n + 1) / 2.",
  }),
  c({
    id: "daa-gcd", unit: 1, title: "GCD by Euclid's method",
    ask: "Find the greatest common divisor of two numbers with recursion.",
    stub: r`
int gcd(int a, int b) {
    // write this
    return 0;
}`,
    fn: r`
int gcd(int a, int b) {
    if (b == 0) return a;
    return gcd(b, a % b);
}`,
    main: r`
int main() {
    int a, b;
    scanf("%d %d", &a, &b);
    printf("%d\n", gcd(a, b));
    return 0;
}`,
    tests: ["84 36\n", "17 5\n", "9 0\n", "12 48\n"],
    hints: ["gcd(a, 0) is a. That is where the recursion stops.", "Otherwise gcd(a, b) is the same as gcd(b, a % b)."],
    exam: "O(log min(a, b)) divisions. This is in the DAA question bank.",
  }),
  c({
    id: "daa-bits", unit: 1, title: "Digits in a binary number",
    ask: "Count how many digits n has when it is written in binary. For example 13 is 1101, so the answer is 4. n is at least 1.",
    stub: r`
int binary_digits(int n) {
    // write this
    return 0;
}`,
    fn: r`
int binary_digits(int n) {
    int count = 1;
    while (n > 1) {
        count++;
        n = n / 2;
    }
    return count;
}`,
    main: r`
int main() {
    int n;
    scanf("%d", &n);
    printf("%d\n", binary_digits(n));
    return 0;
}`,
    tests: ["13\n", "1\n", "16\n", "1023\n"],
    hints: ["Every division by 2 removes one binary digit.", "Start the count at 1, and halve n while it is bigger than 1."],
    exam: "The loop halves n, so it runs ⌊log₂ n⌋ times. That makes it O(log n).",
  }),
  c({
    id: "daa-operations", unit: 1, title: "Count the operations",
    ask: "Papers give this code and ask for its time complexity: for (i = 1; i <= n; i *= 2) for (j = 0; j < n; j++) count++. Write it, and return count, so you can see how it grows.",
    stub: r`
int operations(int n) {
    int count = 0;
    // write the two loops
    return count;
}`,
    fn: r`
int operations(int n) {
    int count = 0;
    for (int i = 1; i <= n; i *= 2)
        for (int j = 0; j < n; j++)
            count++;
    return count;
}`,
    main: r`
int main() {
    int n;
    scanf("%d", &n);
    printf("%d\n", operations(n));
    return 0;
}`,
    tests: ["8\n", "16\n", "17\n", "1\n", "1000\n"],
    hints: ["The outer loop doubles i every time, so it is not i++.", "The inner loop always runs n times."],
    exam: "The outer loop runs ⌊log₂ n⌋ + 1 times and the inner one n times, so it is O(n log n).",
  }),
  c({
    id: "daa-twocalls", unit: 1, title: "A recursion that calls itself twice",
    ask: "Papers give check(x), which prints x and then calls check(x - 1) twice, stopping at 0. Write it so that it returns how many numbers it printed.",
    stub: r`
int check(int x) {
    // print x, then call check(x - 1) twice
    return 0;
}`,
    fn: r`
int check(int x) {
    if (x <= 0) return 0;
    printf("%d ", x);
    return 1 + check(x - 1) + check(x - 1);
}`,
    main: r`
int main() {
    int x;
    scanf("%d", &x);
    int n = check(x);
    printf("\n%d\n", n);
    return 0;
}`,
    tests: ["3\n", "1\n", "0\n", "6\n"],
    hints: ["When x is 0 it prints nothing and returns 0.", "Otherwise print x, then return 1 plus what the two calls return."],
    exam: "T(n) = 2T(n - 1) + 1, which solves to 2ⁿ - 1, so it is O(2ⁿ).",
  }),
  c({
    id: "daa-hanoi", unit: 1, title: "Tower of Hanoi",
    ask: "Print each move to shift n discs from A to C using B, one per line, like A -> C.",
    stub: r`
void hanoi(int n, char from, char to, char via) {
    // write this
}`,
    fn: r`
void hanoi(int n, char from, char to, char via) {
    if (n == 0) return;
    hanoi(n - 1, from, via, to);
    printf("%c -> %c\n", from, to);
    hanoi(n - 1, via, to, from);
}`,
    main: r`
int main() {
    int n;
    scanf("%d", &n);
    hanoi(n, 'A', 'C', 'B');
    return 0;
}`,
    tests: ["1\n", "2\n", "3\n", "5\n"],
    hints: ["To move n discs, first get the top n - 1 out of the way, onto via.", "Then print the move of the biggest disc, and bring the n - 1 discs from via to to."],
    exam: "T(n) = 2T(n - 1) + 1, so 2ⁿ - 1 moves.",
  }),

  // Unit 2
  c({
    id: "daa-binary", unit: 2, title: "Binary search", lab: 4,
    ask: "The array is sorted. Return the position of key, counting from 0, or -1. Halve the range each time.",
    stub: r`
int binary_search(int a[], int low, int high, int key) {
    // write this
    return -1;
}`,
    fn: r`
int binary_search(int a[], int low, int high, int key) {
    if (low > high) return -1;
    int mid = (low + high) / 2;
    if (a[mid] == key) return mid;
    if (key < a[mid]) return binary_search(a, low, mid - 1, key);
    return binary_search(a, mid + 1, high, key);
}`,
    main: r`
int main() {
    int n, a[100], key;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    scanf("%d", &key);
    printf("%d\n", binary_search(a, 0, n - 1, key));
    return 0;
}`,
    tests: ["7\n-15 -6 0 7 9 23 54\n9\n", "7\n-15 -6 0 7 9 23 54\n8\n", "7\n-15 -6 0 7 9 23 54\n54\n", "7\n-15 -6 0 7 9 23 54\n-15\n", "1\n3\n3\n"],
    hints: ["If low has gone past high, the key isn't there.", "Compare the key with the middle one. If it is smaller, only the left half matters.", "Leave the middle out of the next range: mid - 1 or mid + 1."],
    exam: "T(n) = T(n/2) + 1, so O(log n).",
  }),
  c({
    id: "daa-merge", unit: 2, title: "Merge sort", lab: 3, papers: 6,
    ask: "Sort the array with merge sort. Write merge(), which joins two sorted halves, and merge_sort().",
    stub: r`
// a[low..mid] and a[mid+1..high] are sorted. Join them into one sorted run.
void merge(int a[], int low, int mid, int high) {
}

void merge_sort(int a[], int low, int high) {
}`,
    fn: r`
// a[low..mid] and a[mid+1..high] are sorted. Join them into one sorted run.
void merge(int a[], int low, int mid, int high) {
    int b[100], i = low, j = mid + 1, k = low;
    while (i <= mid && j <= high)
        b[k++] = a[i] <= a[j] ? a[i++] : a[j++];
    while (i <= mid) b[k++] = a[i++];
    while (j <= high) b[k++] = a[j++];
    for (k = low; k <= high; k++) a[k] = b[k];
}

void merge_sort(int a[], int low, int high) {
    if (low < high) {
        int mid = (low + high) / 2;
        merge_sort(a, low, mid);
        merge_sort(a, mid + 1, high);
        merge(a, low, mid, high);
    }
}`,
    main: sortMain("merge_sort(a, 0, n - 1);"),
    tests: ["8\n3 5 4 6 9 8 2 1\n", ...SORTS],
    hints: ["merge_sort splits at the middle, sorts both halves by calling itself, then calls merge. It stops when low == high.", "merge needs a second array b. Keep taking the smaller front number of the two halves.", "When one half runs out, copy the rest of the other, then copy b back into a."],
    exam: "T(n) = 2T(n/2) + n, so O(n log n) in every case. It needs O(n) extra space.",
  }),
  c({
    id: "daa-quick", unit: 2, title: "Quick sort, first element as pivot", lab: 4, papers: 12,
    ask: "Sort the array with quick sort. partition() puts the pivot a[low] in its right place and returns that place.",
    stub: r`
int partition(int a[], int low, int high) {
    int pivot = a[low];
    // write this
    return low;
}

void quick_sort(int a[], int low, int high) {
    // write this
}`,
    fn: r`
int partition(int a[], int low, int high) {
    int pivot = a[low];
    int i = low, j = high;
    while (i < j) {
        while (i < high && a[i] <= pivot) i++;
        while (a[j] > pivot) j--;
        if (i < j) {
            int t = a[i];
            a[i] = a[j];
            a[j] = t;
        }
    }
    a[low] = a[j];
    a[j] = pivot;
    return j;
}

void quick_sort(int a[], int low, int high) {
    if (low < high) {
        int p = partition(a, low, high);
        quick_sort(a, low, p - 1);
        quick_sort(a, p + 1, high);
    }
}`,
    main: sortMain("quick_sort(a, 0, n - 1);"),
    tests: ["7\n13 7 25 3 18 10 5\n", ...SORTS],
    hints: ["quick_sort: if low < high, partition, then sort the part before the pivot and the part after it.", "In partition, move i right past numbers <= pivot and j left past numbers > pivot, and swap a[i] with a[j].", "When i and j have crossed, swap the pivot with a[j] and return j."],
    exam: "Best and average O(n log n). Worst O(n²), when the array is already sorted and the pivot is an end element.",
  }),
  c({
    id: "daa-quickletters", unit: 2, title: "Quick sort on letters",
    ask: "Sort the letters of a word in alphabetical order with quick sort. This was a 15-mark question on S, O, R, T, I, N, G.",
    top: `${IO}\n#include <string.h>`,
    stub: r`
void quick_sort(char s[], int low, int high) {
    // write this
}`,
    fn: r`
void quick_sort(char s[], int low, int high) {
    if (low >= high) return;
    char pivot = s[low], t;
    int i = low;
    for (int j = low + 1; j <= high; j++)
        if (s[j] < pivot) {
            i++;
            t = s[i];
            s[i] = s[j];
            s[j] = t;
        }
    s[low] = s[i];
    s[i] = pivot;
    quick_sort(s, low, i - 1);
    quick_sort(s, i + 1, high);
}`,
    main: r`
int main() {
    char s[100];
    scanf("%99s", s);
    quick_sort(s, 0, strlen(s) - 1);
    printf("%s\n", s);
    return 0;
}`,
    tests: ["SORTING\n", "EXAMPLE\n", "A\n", "ZYXW\n"],
    hints: ["Letters compare with < just like numbers, so the same quick sort works on char.", "Here is another partition: keep i at the last letter smaller than the pivot, and go through j from low + 1 to high.", "When s[j] < pivot, move i up one and swap s[i] with s[j]. At the end, swap s[low] with s[i]."],
  }),
  c({
    id: "daa-maxmin", unit: 2, title: "Maximum and minimum by divide and conquer", lab: 6,
    ask: "Find the largest and the smallest number by splitting the array in half. Put them in *max and *min.",
    stub: r`
void max_min(int a[], int low, int high, int *max, int *min) {
    // write this
}`,
    fn: r`
void max_min(int a[], int low, int high, int *max, int *min) {
    if (low == high) {
        *max = *min = a[low];
        return;
    }
    int mid = (low + high) / 2, max2, min2;
    max_min(a, low, mid, max, min);
    max_min(a, mid + 1, high, &max2, &min2);
    if (max2 > *max) *max = max2;
    if (min2 < *min) *min = min2;
}`,
    main: arrayMain(r`int max, min;
    max_min(a, 0, n - 1, &max, &min);
    printf("%d %d\n", max, min);`),
    tests: SORTS,
    hints: ["With one number, it is both the maximum and the minimum.", "Otherwise do each half. The second half needs its own two variables: call with &max2 and &min2.", "Then compare: *max is the bigger of the two maximums, and *min the smaller of the two minimums."],
    exam: "With a separate case for two elements it takes 3n/2 - 2 comparisons, against 2n - 2 for the simple loop.",
  }),
  c({
    id: "daa-subarray", unit: 2, title: "Maximum subarray by divide and conquer", papers: 4,
    ask: "Find the largest sum of a run of neighbouring numbers, with divide and conquer. If every number is negative, the answer is the largest single number.",
    stub: r`
// The best run that crosses from mid to mid + 1
int crossing(int a[], int low, int mid, int high) {
    return 0;
}

int max_subarray(int a[], int low, int high) {
    return 0;
}`,
    fn: r`
// The best run that crosses from mid to mid + 1
int crossing(int a[], int low, int mid, int high) {
    int sum = 0, left = a[mid], right = a[mid + 1];
    for (int i = mid; i >= low; i--) {
        sum += a[i];
        if (sum > left) left = sum;
    }
    sum = 0;
    for (int i = mid + 1; i <= high; i++) {
        sum += a[i];
        if (sum > right) right = sum;
    }
    return left + right;
}

int max_subarray(int a[], int low, int high) {
    if (low == high) return a[low];
    int mid = (low + high) / 2;
    int l = max_subarray(a, low, mid);
    int r = max_subarray(a, mid + 1, high);
    int c = crossing(a, low, mid, high);
    if (l >= r && l >= c) return l;
    return r >= c ? r : c;
}`,
    main: arrayMain(r`printf("%d\n", max_subarray(a, 0, n - 1));`),
    tests: ["8\n-2 -5 6 -2 -3 1 5 -6\n", "9\n-2 1 -3 4 -1 2 1 -5 4\n", "4\n-8 -3 -6 -2\n", "1\n7\n", "5\n1 2 3 4 5\n"],
    hints: ["The best run is in the left half, in the right half, or crosses the middle. Return the biggest of the three.", "For the crossing one, start at mid and go left keeping the best sum, then start at mid + 1 and go right.", "Start left at a[mid], not at 0. Starting at 0 gives the wrong answer when every number is negative."],
    exam: "T(n) = 2T(n/2) + n, so O(n log n). When all are negative it returns the largest element, which May 2025 asked.",
  }),
  c({
    id: "daa-strassen", unit: 2, title: "Strassen's multiplication, 2 × 2", lab: 5, papers: 4,
    ask: "Multiply two 2 × 2 matrices with Strassen's seven products. Print M1 to M7 on one line, then the two rows of the answer.",
    stub: r`
void strassen(int a[2][2], int b[2][2], int c[2][2]) {
    // work out m1 to m7, print them, and fill c
}`,
    fn: r`
void strassen(int a[2][2], int b[2][2], int c[2][2]) {
    int m1 = (a[0][0] + a[1][1]) * (b[0][0] + b[1][1]);
    int m2 = (a[1][0] + a[1][1]) * b[0][0];
    int m3 = a[0][0] * (b[0][1] - b[1][1]);
    int m4 = a[1][1] * (b[1][0] - b[0][0]);
    int m5 = (a[0][0] + a[0][1]) * b[1][1];
    int m6 = (a[1][0] - a[0][0]) * (b[0][0] + b[0][1]);
    int m7 = (a[0][1] - a[1][1]) * (b[1][0] + b[1][1]);
    printf("%d %d %d %d %d %d %d\n", m1, m2, m3, m4, m5, m6, m7);
    c[0][0] = m1 + m4 - m5 + m7;
    c[0][1] = m3 + m5;
    c[1][0] = m2 + m4;
    c[1][1] = m1 - m2 + m3 + m6;
}`,
    main: r`
int main() {
    int a[2][2], b[2][2], c[2][2];
    for (int i = 0; i < 4; i++) scanf("%d", &a[i / 2][i % 2]);
    for (int i = 0; i < 4; i++) scanf("%d", &b[i / 2][i % 2]);
    strassen(a, b, c);
    printf("%d %d\n%d %d\n", c[0][0], c[0][1], c[1][0], c[1][1]);
    return 0;
}`,
    tests: ["1 3 7 5\n6 8 4 2\n", "1 2 3 4\n5 6 7 8\n", "1 0 0 1\n9 -3 2 4\n"],
    hints: ["M1 = (A11 + A22)(B11 + B22), M2 = (A21 + A22)B11, M3 = A11(B12 - B22), M4 = A22(B21 - B11).", "M5 = (A11 + A12)B22, M6 = (A21 - A11)(B11 + B12), M7 = (A12 - A22)(B21 + B22).", "C11 = M1 + M4 - M5 + M7, C12 = M3 + M5, C21 = M2 + M4, C22 = M1 - M2 + M3 + M6. In C, A11 is a[0][0]."],
    exam: "T(n) = 7T(n/2) + n², so O(n^2.81), against O(n³) for the usual way.",
  }),
  c({
    id: "daa-closest", unit: 2, title: "Closest pair of points", papers: 2,
    ask: "Find the smallest distance between any two of n points. Comparing every pair is fine here. Print it with 3 decimals.",
    top: `${IO}\n#include <math.h>\n\nstruct point { double x, y; };`,
    stub: r`
double closest(struct point p[], int n) {
    // write this
    return 0;
}`,
    fn: r`
double closest(struct point p[], int n) {
    double best = -1;
    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++) {
            double dx = p[i].x - p[j].x, dy = p[i].y - p[j].y;
            double d = sqrt(dx * dx + dy * dy);
            if (best < 0 || d < best) best = d;
        }
    return best;
}`,
    main: r`
int main() {
    int n;
    struct point p[50];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%lf %lf", &p[i].x, &p[i].y);
    printf("%.3f\n", closest(p, n));
    return 0;
}`,
    tests: ["6\n2 3\n12 30\n40 50\n5 1\n12 10\n3 4\n", "2\n0 0\n3 4\n", "4\n1 1\n1 1\n5 5\n9 9\n"],
    hints: ["Take each pair once: i from 0, and j from i + 1.", "The distance is sqrt(dx * dx + dy * dy).", "Keep the smallest so far. Start it at the first distance, not at 0."],
    exam: "This is O(n²). Divide and conquer sorts by x, solves both halves, and checks a strip of width 2d where each point needs at most 7 comparisons. That gives O(n log n).",
  }),
  c({
    id: "daa-hull", unit: 2, title: "Convex hull", lab: 6, papers: 1,
    ask: "Print the points on the convex hull by gift wrapping. Start from the leftmost point (the lowest if two tie) and go anticlockwise. No three points are in one line.",
    top: `${IO}\n\nstruct point { int x, y; };`,
    stub: r`
// Positive when p -> q -> s turns left (anticlockwise)
int turn(struct point p, struct point q, struct point s) {
    return (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
}

void hull(struct point p[], int n) {
    // print each hull point as "x y"
}`,
    fn: r`
// Positive when p -> q -> s turns left (anticlockwise)
int turn(struct point p, struct point q, struct point s) {
    return (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
}

void hull(struct point p[], int n) {
    int start = 0;
    for (int i = 1; i < n; i++)
        if (p[i].x < p[start].x || (p[i].x == p[start].x && p[i].y < p[start].y)) start = i;
    int at = start;
    do {
        printf("%d %d\n", p[at].x, p[at].y);
        int next = (at + 1) % n;
        for (int i = 0; i < n; i++)
            if (turn(p[at], p[next], p[i]) < 0) next = i;
        at = next;
    } while (at != start);
}`,
    main: r`
int main() {
    int n;
    struct point p[50];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d %d", &p[i].x, &p[i].y);
    hull(p, n);
    return 0;
}`,
    tests: ["7\n0 3\n2 2\n1 1\n2 1\n3 0\n0 0\n3 3\n", "3\n0 0\n4 1\n2 5\n", "6\n0 0\n10 1\n9 9\n1 8\n5 4\n4 5\n"],
    hints: ["Find the leftmost point first. It is always on the hull.", "From the current point, guess any next point. If some point lies to the right of the line to it (turn < 0), that point is a better next.", "Print, move on to next, and stop when you are back at the start. A do … while loop fits this."],
    exam: "Gift wrapping is O(nh) for h hull points. Quick hull is the divide and conquer way.",
  }),

  // Unit 3
  c({
    id: "daa-fracknap", unit: 3, title: "Fractional knapsack", lab: 7, papers: 4,
    ask: "Items can be cut. Fill the bag by the greedy method so that the value is the largest, and return it. It is printed with 2 decimals.",
    top: `${IO}\n\nstruct item { double w, v; };`,
    stub: r`
double knapsack(struct item a[], int n, double capacity) {
    // sort by value per kg, then fill the bag
    return 0;
}`,
    fn: r`
double knapsack(struct item a[], int n, double capacity) {
    for (int i = 0; i < n - 1; i++)
        for (int j = 0; j < n - 1 - i; j++)
            if (a[j].v / a[j].w < a[j + 1].v / a[j + 1].w) {
                struct item t = a[j];
                a[j] = a[j + 1];
                a[j + 1] = t;
            }
    double total = 0;
    for (int i = 0; i < n && capacity > 0; i++) {
        double take = a[i].w < capacity ? a[i].w : capacity;
        total += take * a[i].v / a[i].w;
        capacity -= take;
    }
    return total;
}`,
    main: r`
int main() {
    int n;
    double capacity;
    struct item a[50];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%lf %lf", &a[i].w, &a[i].v);
    scanf("%lf", &capacity);
    printf("%.2f\n", knapsack(a, n, capacity));
    return 0;
}`,
    tests: ["5\n5 30\n10 40\n15 45\n22 77\n25 90\n60\n", "3\n10 60\n20 100\n30 120\n50\n", "2\n5 10\n5 20\n100\n", "1\n10 50\n4\n"],
    hints: ["Work out value / weight for each item, and sort so that the biggest comes first.", "Take the whole item if it fits. Otherwise take only what fits, and its share of the value.", "Stop when the bag is full."],
    exam: "O(n log n) for the sort. Greedy gives the best answer here, and it doesn't for 0/1 knapsack.",
  }),
  c({
    id: "daa-huffman", unit: 3, title: "Huffman coding: total bits", lab: 7, papers: 7,
    ask: "Given how often each character comes, find the total number of bits after Huffman coding. Keep joining the two smallest, and add up every joined sum.",
    stub: r`
int huffman(int f[], int n) {
    // write this
    return 0;
}`,
    fn: r`
int huffman(int f[], int n) {
    int total = 0;
    while (n > 1) {
        for (int pass = 0; pass < 2; pass++) {
            int last = n - 1 - pass, small = 0;
            for (int i = 1; i <= last; i++)
                if (f[i] < f[small]) small = i;
            int t = f[small];
            f[small] = f[last];
            f[last] = t;
        }
        f[n - 2] = f[n - 2] + f[n - 1];
        total += f[n - 2];
        n--;
    }
    return total;
}`,
    main: arrayMain(r`printf("%d\n", huffman(a, n));`),
    tests: ["6\n45 13 12 16 9 5\n", "8\n1 1 2 3 5 8 13 21\n", "2\n7 3\n", "5\n5 48 7 17 10\n"],
    hints: ["Each time, take out the two smallest numbers and put back their sum.", "Each sum is one join in the tree. All the sums added together are the total bits.", "An easy way to take the smallest out is to swap it to the end of the array and make n one less."],
    exam: "For 45, 13, 12, 16, 9, 5 (in thousands) it is 224 thousand bits, against 300 thousand with fixed 3-bit codes. With a heap it is O(n log n).",
  }),
  c({
    id: "daa-huffcodes", unit: 3, title: "Huffman codes for each letter", lab: 7, papers: 7,
    ask: "Print the length of each letter's Huffman code, as \"letter length\", in the order given. Lengths are asked and not the codes, because 0 and 1 can be swapped at any branch. No two sums ever tie in the tests.",
    top: `${IO}\n\nstruct node { int freq, parent, used; };`,
    stub: r`
// t[0..n-1] are the letters. Add the joined nodes after them and set each parent.
void build(struct node t[], int n) {
}

// How many steps it is from node i up to the root
int depth(struct node t[], int i) {
    return 0;
}`,
    fn: r`
// t[0..n-1] are the letters. Add the joined nodes after them and set each parent.
void build(struct node t[], int n) {
    for (int k = n; k < 2 * n - 1; k++) {
        int pick[2];
        for (int p = 0; p < 2; p++) {
            int small = -1;
            for (int i = 0; i < k; i++)
                if (!t[i].used && (small < 0 || t[i].freq < t[small].freq)) small = i;
            t[small].used = 1;
            t[small].parent = k;
            pick[p] = small;
        }
        t[k].freq = t[pick[0]].freq + t[pick[1]].freq;
        t[k].used = 0;
        t[k].parent = -1;
    }
}

// How many steps it is from node i up to the root
int depth(struct node t[], int i) {
    int d = 0;
    while (t[i].parent != -1) {
        i = t[i].parent;
        d++;
    }
    return d;
}`,
    main: r`
int main() {
    int n;
    char name[30];
    struct node t[60];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) {
        scanf(" %c %d", &name[i], &t[i].freq);
        t[i].parent = -1;
        t[i].used = 0;
    }
    build(t, n);
    for (int i = 0; i < n; i++) printf("%c %d\n", name[i], depth(t, i));
    return 0;
}`,
    tests: ["6\nP 45\nQ 13\nR 12\nS 16\nT 9\nU 5\n", "5\na 5\nb 48\nc 7\nd 17\ne 10\n", "2\nx 1\ny 9\n"],
    hints: ["n letters need n - 1 joins, so the new nodes are k = n to 2n - 2.", "For each new node, find the smallest unused node twice. Mark it used and set its parent to k.", "depth walks up through parent until it reaches -1, counting the steps."],
  }),
  c({
    id: "daa-traversals", unit: 3, title: "Tree traversals", lab: 8, papers: 2,
    ask: "Numbers go into a binary search tree. Write the inorder, preorder and postorder traversals.",
    top: `${IO}\n#include <stdlib.h>\n\nstruct node {\n    int data;\n    struct node *left, *right;\n};`,
    stub: r`
void inorder(struct node *t) {
}

void preorder(struct node *t) {
}

void postorder(struct node *t) {
}`,
    fn: r`
void inorder(struct node *t) {
    if (t == NULL) return;
    inorder(t->left);
    printf("%d ", t->data);
    inorder(t->right);
}

void preorder(struct node *t) {
    if (t == NULL) return;
    printf("%d ", t->data);
    preorder(t->left);
    preorder(t->right);
}

void postorder(struct node *t) {
    if (t == NULL) return;
    postorder(t->left);
    postorder(t->right);
    printf("%d ", t->data);
}`,
    main: r`
struct node *insert(struct node *t, int x) {
    if (t == NULL) {
        t = malloc(sizeof(struct node));
        t->data = x;
        t->left = t->right = NULL;
    } else if (x < t->data) t->left = insert(t->left, x);
    else t->right = insert(t->right, x);
    return t;
}

int main() {
    int n, x;
    struct node *root = NULL;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) {
        scanf("%d", &x);
        root = insert(root, x);
    }
    inorder(root);
    printf("\n");
    preorder(root);
    printf("\n");
    postorder(root);
    printf("\n");
    return 0;
}`,
    tests: ["7\n50 30 70 20 40 60 80\n", "5\n1 2 3 4 5\n", "1\n9\n", "6\n8 3 10 1 6 14\n"],
    hints: ["Each one stops when t is NULL, and calls itself on t->left and t->right.", "Only the place of the printf changes: between the two calls, before them, or after them."],
    exam: "Inorder of a binary search tree comes out sorted. Each traversal is O(n).",
  }),
  c({
    id: "daa-kruskal", unit: 3, title: "Kruskal's minimum spanning tree", papers: 5,
    ask: "Print the edges Kruskal's algorithm picks, in the order it picks them, as \"u v w\", then the total cost. The vertices are 0 to n - 1, and no two weights are the same.",
    top: `${IO}\n\nstruct edge { int u, v, w; };\nint parent[50];`,
    stub: r`
// The root of the set x belongs to
int find(int x) {
    return x;
}

int kruskal(struct edge e[], int m, int n) {
    // sort the edges, then take each one that doesn't make a cycle
    return 0;
}`,
    fn: r`
// The root of the set x belongs to
int find(int x) {
    while (parent[x] != x) x = parent[x];
    return x;
}

int kruskal(struct edge e[], int m, int n) {
    int total = 0;
    for (int i = 0; i < n; i++) parent[i] = i;
    for (int i = 0; i < m - 1; i++)
        for (int j = 0; j < m - 1 - i; j++)
            if (e[j].w > e[j + 1].w) {
                struct edge t = e[j];
                e[j] = e[j + 1];
                e[j + 1] = t;
            }
    for (int i = 0; i < m; i++) {
        int a = find(e[i].u), b = find(e[i].v);
        if (a != b) {
            printf("%d %d %d\n", e[i].u, e[i].v, e[i].w);
            total += e[i].w;
            parent[a] = b;
        }
    }
    return total;
}`,
    main: r`
int main() {
    int n, m;
    struct edge e[100];
    scanf("%d %d", &n, &m);
    for (int i = 0; i < m; i++) scanf("%d %d %d", &e[i].u, &e[i].v, &e[i].w);
    int total = kruskal(e, m, n);
    printf("%d\n", total);
    return 0;
}`,
    tests: ["7 10\n0 1 6\n0 6 15\n1 3 5\n1 2 11\n2 3 17\n2 6 25\n2 5 9\n3 4 22\n4 5 10\n5 6 12\n", "4 5\n0 1 10\n0 2 6\n0 3 5\n1 3 15\n2 3 4\n", "2 1\n0 1 3\n", "5 7\n0 1 2\n0 3 6\n1 2 3\n1 3 8\n1 4 5\n2 4 7\n3 4 9\n"],
    hints: ["Start with every vertex as its own parent, and sort the edges by weight.", "find(x) goes up through parent until it reaches a vertex that is its own parent.", "If find(u) and find(v) differ, take the edge and join the sets: parent[find(u)] = find(v)."],
    exam: "O(E log E) for the sort. Kruskal suits a graph with few edges.",
  }),
  c({
    id: "daa-prim", unit: 3, title: "Prim's minimum spanning tree", papers: 5,
    ask: "The graph is a matrix where 0 means no edge. Start from vertex 0. Print each edge as Prim's algorithm adds it, \"from to weight\", then the total. No two weights are the same.",
    top: `${IO}\n#define MAX 20\n#define INF 9999`,
    stub: r`
int prim(int g[MAX][MAX], int n) {
    // write this
    return 0;
}`,
    fn: r`
int prim(int g[MAX][MAX], int n) {
    int in[MAX] = {0}, total = 0;
    in[0] = 1;
    for (int count = 1; count < n; count++) {
        int best = INF, a = -1, b = -1;
        for (int i = 0; i < n; i++)
            if (in[i])
                for (int j = 0; j < n; j++)
                    if (!in[j] && g[i][j] && g[i][j] < best) {
                        best = g[i][j];
                        a = i;
                        b = j;
                    }
        printf("%d %d %d\n", a, b, best);
        in[b] = 1;
        total += best;
    }
    return total;
}`,
    main: r`
int main() {
    int n, g[MAX][MAX];
    scanf("%d", &n);
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) scanf("%d", &g[i][j]);
    int total = prim(g, n);
    printf("%d\n", total);
    return 0;
}`,
    tests: ["5\n0 2 0 6 0\n2 0 3 8 5\n0 3 0 0 7\n6 8 0 0 9\n0 5 7 9 0\n", "7\n0 6 0 0 0 0 15\n6 0 11 5 0 0 0\n0 11 0 17 0 9 25\n0 5 17 0 22 0 0\n0 0 0 22 0 10 0\n0 0 9 0 10 0 12\n15 0 25 0 0 12 0\n", "2\n0 4\n4 0\n"],
    hints: ["Keep an array of which vertices are already in the tree. Vertex 0 starts in it.", "Repeat n - 1 times: of all edges from a vertex inside to one outside, take the cheapest.", "Skip g[i][j] == 0, because it means there is no edge."],
    exam: "O(V²) with a matrix and a key array, which suits a graph with many edges. This simple version is O(V³).",
  }),
  c({
    id: "daa-knapsack", unit: 3, title: "0/1 knapsack by dynamic programming", papers: 7,
    ask: "Items can't be cut. Print the largest value that fits, then the item numbers taken, counting from 1, in increasing order. If skipping an item gives the same value, skip it.",
    top: `${IO}\n#define MAX 101`,
    stub: r`
void knapsack(int w[], int v[], int n, int capacity) {
    int k[20][MAX];
    // fill the table, print the value, then the items taken
}`,
    fn: r`
void knapsack(int w[], int v[], int n, int capacity) {
    int k[20][MAX], taken[20] = {0};
    for (int i = 0; i <= n; i++)
        for (int c = 0; c <= capacity; c++) {
            if (i == 0 || c == 0) k[i][c] = 0;
            else {
                k[i][c] = k[i - 1][c];
                if (w[i] <= c && v[i] + k[i - 1][c - w[i]] > k[i][c])
                    k[i][c] = v[i] + k[i - 1][c - w[i]];
            }
        }
    printf("%d\n", k[n][capacity]);
    for (int i = n, c = capacity; i > 0; i--)
        if (k[i][c] != k[i - 1][c]) {
            taken[i] = 1;
            c -= w[i];
        }
    for (int i = 1; i <= n; i++)
        if (taken[i]) printf("%d ", i);
    printf("\n");
}`,
    main: r`
int main() {
    int n, capacity, w[20], v[20];
    scanf("%d", &n);
    for (int i = 1; i <= n; i++) scanf("%d %d", &w[i], &v[i]);
    scanf("%d", &capacity);
    knapsack(w, v, n, capacity);
    return 0;
}`,
    tests: ["4\n2 3\n5 7\n8 10\n1 2\n15\n", "3\n1 15\n3 20\n4 30\n4\n", "4\n2 3\n3 4\n4 5\n5 6\n5\n", "2\n9 100\n8 50\n5\n"],
    hints: ["k[i][c] is the best value using the first i items in a bag of c. Row 0 and column 0 are 0.", "For each box: skip the item, k[i-1][c], or take it if it fits, v[i] + k[i-1][c - w[i]]. Keep the bigger.", "To find the items, start at k[n][capacity] and go up. If the box above is different, the item was taken, so take its weight off c."],
    exam: "O(nW) time and space. The first test is the spaceship question from a CT.",
  }),
  c({
    id: "daa-mcm", unit: 3, title: "Matrix chain multiplication", papers: 4,
    ask: "Matrix i has size p[i-1] × p[i]. Print the fewest multiplications, then the best bracketing, like ((A1(A2A3))A4). If two splits tie, use the first.",
    top: `${IO}\n#define MAX 15\n\nint m[MAX][MAX], s[MAX][MAX];`,
    stub: r`
void print_order(int i, int j) {
}

void matrix_chain(int p[], int n) {
    // fill m (the cost) and s (where to split)
}`,
    fn: r`
void print_order(int i, int j) {
    if (i == j) {
        printf("A%d", i);
        return;
    }
    printf("(");
    print_order(i, s[i][j]);
    print_order(s[i][j] + 1, j);
    printf(")");
}

void matrix_chain(int p[], int n) {
    for (int i = 1; i <= n; i++) m[i][i] = 0;
    for (int len = 2; len <= n; len++)
        for (int i = 1; i + len - 1 <= n; i++) {
            int j = i + len - 1;
            m[i][j] = -1;
            for (int k = i; k < j; k++) {
                int cost = m[i][k] + m[k + 1][j] + p[i - 1] * p[k] * p[j];
                if (m[i][j] < 0 || cost < m[i][j]) {
                    m[i][j] = cost;
                    s[i][j] = k;
                }
            }
        }
}`,
    main: r`
int main() {
    int n, p[MAX];
    scanf("%d", &n);
    for (int i = 0; i <= n; i++) scanf("%d", &p[i]);
    matrix_chain(p, n);
    printf("%d\n", m[1][n]);
    print_order(1, n);
    printf("\n");
    return 0;
}`,
    tests: ["4\n5 4 6 2 7\n", "6\n30 35 15 5 10 20 25\n", "3\n10 100 5 50\n", "1\n4 9\n"],
    hints: ["Fill the table by length: first pairs, then runs of three, and so on. m[i][i] is 0.", "For each split k: cost = m[i][k] + m[k+1][j] + p[i-1] * p[k] * p[j]. Keep the smallest, and store k in s[i][j].", "print_order(i, j): one matrix prints A and its number. Otherwise print (, both parts split at s[i][j], then )."],
    exam: "O(n³) time and O(n²) space.",
  }),
  c({
    id: "daa-lcs", unit: 3, title: "Longest common subsequence", lab: 9, papers: 6,
    ask: "Print the length of the longest common subsequence of two strings, then the subsequence. While going back, if the boxes above and to the left are equal, go up.",
    top: `${IO}\n#include <string.h>`,
    stub: r`
void lcs(char x[], char y[]) {
    int c[51][51];
    // fill the table, print the length, then walk back for the letters
}`,
    fn: r`
void lcs(char x[], char y[]) {
    int c[51][51];
    int m = strlen(x), n = strlen(y);
    for (int i = 0; i <= m; i++)
        for (int j = 0; j <= n; j++) {
            if (i == 0 || j == 0) c[i][j] = 0;
            else if (x[i - 1] == y[j - 1]) c[i][j] = c[i - 1][j - 1] + 1;
            else c[i][j] = c[i - 1][j] >= c[i][j - 1] ? c[i - 1][j] : c[i][j - 1];
        }
    char out[51];
    int k = c[m][n], i = m, j = n;
    printf("%d\n", k);
    out[k] = '\0';
    while (i > 0 && j > 0) {
        if (x[i - 1] == y[j - 1]) {
            out[--k] = x[i - 1];
            i--;
            j--;
        } else if (c[i - 1][j] >= c[i][j - 1]) i--;
        else j--;
    }
    printf("%s\n", out);
}`,
    main: r`
int main() {
    char x[51], y[51];
    scanf("%50s %50s", x, y);
    lcs(x, y);
    return 0;
}`,
    tests: ["10010101 010110110\n", "ABCBDAB BDCABA\n", "AGGTAB GXTXAYB\n", "ABC XYZ\n", "SAME SAME\n"],
    hints: ["c[i][j] is for the first i letters of x and the first j of y. Row 0 and column 0 are 0.", "If the letters match, take the diagonal box plus 1. If not, take the bigger of the box above and the box to the left.", "Walk back from the last box. A match gives a letter, and you go diagonally. The letters come out backwards, so fill the answer from its end."],
    exam: "O(mn) time and space. The first test is from the Dec 2025 end-sem.",
  }),
  c({
    id: "daa-obst", unit: 3, title: "Optimal binary search tree", papers: 6,
    ask: "Keys 1 to n are looked up f[i] times each. Print the lowest total cost, then the root of the best tree. The root is at level 1. If two roots tie, use the smaller key.",
    top: `${IO}\n#define MAX 15`,
    stub: r`
void obst(int f[], int n) {
    int cost[MAX][MAX], root[MAX][MAX];
    // write this
}`,
    fn: r`
void obst(int f[], int n) {
    int cost[MAX][MAX], root[MAX][MAX];
    for (int i = 1; i <= n + 1; i++) cost[i][i - 1] = 0;
    for (int len = 1; len <= n; len++)
        for (int i = 1; i + len - 1 <= n; i++) {
            int j = i + len - 1, sum = 0;
            for (int k = i; k <= j; k++) sum += f[k];
            cost[i][j] = -1;
            for (int k = i; k <= j; k++) {
                int c = cost[i][k - 1] + cost[k + 1][j] + sum;
                if (cost[i][j] < 0 || c < cost[i][j]) {
                    cost[i][j] = c;
                    root[i][j] = k;
                }
            }
        }
    printf("%d\n%d\n", cost[1][n], root[1][n]);
}`,
    main: r`
int main() {
    int n, f[MAX];
    scanf("%d", &n);
    for (int i = 1; i <= n; i++) scanf("%d", &f[i]);
    obst(f, n);
    return 0;
}`,
    tests: ["4\n4 2 6 3\n", "3\n34 8 50\n", "1\n5\n", "5\n10 3 9 2 7\n"],
    hints: ["cost[i][j] is the best cost for keys i to j. An empty range, cost[i][i-1], costs 0.", "Try each key k as the root: cost[i][k-1] + cost[k+1][j], plus the sum of f from i to j.", "Fill by length, as in matrix chain. Remember the k that gave the smallest."],
    exam: "O(n³). For 4, 2, 6, 3 the cost is 26 and the root is key 3.",
  }),
  c({
    id: "daa-coins", unit: 3, title: "Giving change with the fewest notes", papers: 2,
    ask: "A fruit seller must return some money. The notes and coins are 100, 50, 20, 10, 5, 2 and 1. Use the greedy method and print each one used, as \"value count\", biggest first.",
    stub: r`
void change(int amount) {
    int coin[] = {100, 50, 20, 10, 5, 2, 1};
    // write this
}`,
    fn: r`
void change(int amount) {
    int coin[] = {100, 50, 20, 10, 5, 2, 1};
    for (int i = 0; i < 7; i++) {
        int count = amount / coin[i];
        if (count > 0) printf("%d %d\n", coin[i], count);
        amount = amount % coin[i];
    }
}`,
    main: r`
int main() {
    int amount;
    scanf("%d", &amount);
    change(amount);
    return 0;
}`,
    tests: ["40\n", "188\n", "1\n", "999\n"],
    hints: ["Go through the coins from the biggest.", "amount / coin tells you how many fit, and amount % coin is what is left."],
    exam: "A 15-mark question in May 2024. Greedy works for these notes, and it can fail for others: 6 from {4, 3, 1} gives 4 + 1 + 1, and 3 + 3 is better.",
  }),

  // Unit 4
  c({
    id: "daa-queens", unit: 4, title: "N-queens: the first arrangement", lab: 10, papers: 9,
    ask: "Place n queens so that none attacks another. Go row by row and try columns from the left. Print the column of each row's queen, counting from 1, or \"No solution\".",
    top: `${IO}\n#include <stdlib.h>\n\nint col[20];`,
    stub: r`
// Can a queen stand at row r, column c, with rows 1 to r - 1 filled?
int safe(int r, int c) {
    return 0;
}

// Fill rows r to n. Return 1 if it can be done.
int place(int r, int n) {
    return 0;
}`,
    fn: r`
// Can a queen stand at row r, column c, with rows 1 to r - 1 filled?
int safe(int r, int c) {
    for (int i = 1; i < r; i++)
        if (col[i] == c || abs(col[i] - c) == r - i) return 0;
    return 1;
}

// Fill rows r to n. Return 1 if it can be done.
int place(int r, int n) {
    if (r > n) return 1;
    for (int c = 1; c <= n; c++)
        if (safe(r, c)) {
            col[r] = c;
            if (place(r + 1, n)) return 1;
        }
    return 0;
}`,
    main: r`
int main() {
    int n;
    scanf("%d", &n);
    if (!place(1, n)) printf("No solution\n");
    else {
        for (int i = 1; i <= n; i++) printf("%d ", col[i]);
        printf("\n");
    }
    return 0;
}`,
    tests: ["4\n", "8\n", "3\n", "1\n", "6\n"],
    hints: ["col[i] is the column of the queen in row i, so two queens never share a row.", "Two queens attack each other if the columns are equal, or if abs(col[i] - c) == r - i, which is a diagonal.", "place(r): if r > n, all are placed. Otherwise try each safe column and call place(r + 1). If that fails, try the next column. That is the backtracking."],
    exam: "Draw the state space tree for 4 queens. The first answer is 2, 4, 1, 3.",
  }),
  c({
    id: "daa-queenscount", unit: 4, title: "N-queens: how many arrangements", papers: 9,
    ask: "Count every way to place n queens so that none attacks another. A CT asked this for an 8 × 8 garden of flowers.",
    top: `${IO}\n#include <stdlib.h>\n\nint col[20];`,
    stub: r`
int safe(int r, int c) {
    for (int i = 1; i < r; i++)
        if (col[i] == c || abs(col[i] - c) == r - i) return 0;
    return 1;
}

// How many ways are there to fill rows r to n?
int count(int r, int n) {
    return 0;
}`,
    fn: r`
int safe(int r, int c) {
    for (int i = 1; i < r; i++)
        if (col[i] == c || abs(col[i] - c) == r - i) return 0;
    return 1;
}

// How many ways are there to fill rows r to n?
int count(int r, int n) {
    if (r > n) return 1;
    int ways = 0;
    for (int c = 1; c <= n; c++)
        if (safe(r, c)) {
            col[r] = c;
            ways += count(r + 1, n);
        }
    return ways;
}`,
    main: r`
int main() {
    int n;
    scanf("%d", &n);
    printf("%d\n", count(1, n));
    return 0;
}`,
    tests: ["8\n", "4\n", "2\n", "1\n", "6\n"],
    hints: ["It is the same search, and it doesn't stop at the first answer.", "When r > n, one full arrangement is found, so return 1.", "Otherwise add up count(r + 1, n) over every safe column."],
    exam: "There are 92 ways for 8 queens, and 2 for 4 queens.",
  }),
  c({
    id: "daa-subsets", unit: 4, title: "Sum of subsets", papers: 5,
    ask: "The numbers are positive and in increasing order. Print every subset that adds up to the target, one per line. Try taking a number before leaving it out. If there is none, print \"None\".",
    top: `${IO}\n\nint a[20], pick[20], n, target, found = 0;`,
    stub: r`
// sum is what the numbers picked from a[0..i-1] add up to
void subsets(int i, int sum) {
}`,
    fn: r`
// sum is what the numbers picked from a[0..i-1] add up to
void subsets(int i, int sum) {
    if (sum == target) {
        found = 1;
        for (int j = 0; j < i; j++)
            if (pick[j]) printf("%d ", a[j]);
        printf("\n");
        return;
    }
    if (i == n || sum + a[i] > target) return;
    pick[i] = 1;
    subsets(i + 1, sum + a[i]);
    pick[i] = 0;
    subsets(i + 1, sum);
}`,
    main: r`
int main() {
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    scanf("%d", &target);
    subsets(0, 0);
    if (!found) printf("None\n");
    return 0;
}`,
    tests: ["4\n3 6 8 10\n14\n", "6\n5 10 12 13 15 18\n30\n", "4\n1 2 3 4\n5\n", "3\n2 4 6\n5\n"],
    hints: ["When sum == target, print the picked numbers and go back.", "Stop when there are no numbers left, or when even the next one is too big. That works because they are sorted.", "Otherwise set pick[i] = 1 and go on with sum + a[i]. Then set pick[i] = 0 and go on with sum."],
    exam: "The first test is from a CT: {3, 6, 8, 10} with target 14 gives 6 + 8. Worst case O(2ⁿ).",
  }),
  c({
    id: "daa-hamilton", unit: 4, title: "Hamiltonian circuits", papers: 5,
    ask: "Print every Hamiltonian circuit that starts at vertex 1, one per line, ending with 1 again. Try the next vertex in increasing order. If there is none, print \"None\".",
    top: `${IO}\n#define MAX 12\n\nint g[MAX][MAX], x[MAX], used[MAX], n, found = 0;`,
    stub: r`
// x[1..k-1] is the path so far. Choose x[k].
void circuit(int k) {
}`,
    fn: r`
// x[1..k-1] is the path so far. Choose x[k].
void circuit(int k) {
    if (k > n) {
        if (g[x[n]][1]) {
            found = 1;
            for (int i = 1; i <= n; i++) printf("%d ", x[i]);
            printf("1\n");
        }
        return;
    }
    for (int v = 2; v <= n; v++)
        if (!used[v] && g[x[k - 1]][v]) {
            used[v] = 1;
            x[k] = v;
            circuit(k + 1);
            used[v] = 0;
        }
}`,
    main: r`
int main() {
    int m, a, b;
    scanf("%d %d", &n, &m);
    for (int i = 0; i < m; i++) {
        scanf("%d %d", &a, &b);
        g[a][b] = g[b][a] = 1;
    }
    x[1] = 1;
    used[1] = 1;
    circuit(2);
    if (!found) printf("None\n");
    return 0;
}`,
    tests: ["8 11\n1 2\n2 8\n8 7\n1 8\n1 4\n2 3\n3 4\n4 5\n5 6\n5 8\n6 7\n", "4 6\n1 2\n1 3\n1 4\n2 3\n2 4\n3 4\n", "4 3\n1 2\n2 3\n3 4\n", "3 3\n1 2\n2 3\n1 3\n"],
    hints: ["Place k tries every vertex that isn't used yet and has an edge from x[k - 1].", "After trying a vertex, set used[v] back to 0, so other paths can use it.", "When k > n, all are placed. It is a circuit only if the last vertex has an edge back to 1."],
    exam: "The first test is the graph from a CT. Each circuit comes out twice, once in each direction.",
  }),
  c({
    id: "daa-colouring", unit: 4, title: "Graph colouring",
    ask: "Colour the vertices with colours 1 to m so that neighbours differ. Print the colours of the first answer, trying small colours first, or \"Not possible\".",
    top: `${IO}\n#define MAX 12\n\nint g[MAX][MAX], colour[MAX], n, m;`,
    stub: r`
// Colour vertices k to n. Return 1 if it can be done.
int paint(int k) {
    return 0;
}`,
    fn: r`
// Colour vertices k to n. Return 1 if it can be done.
int paint(int k) {
    if (k > n) return 1;
    for (int c = 1; c <= m; c++) {
        int ok = 1;
        for (int i = 1; i <= n; i++)
            if (g[k][i] && colour[i] == c) ok = 0;
        if (ok) {
            colour[k] = c;
            if (paint(k + 1)) return 1;
            colour[k] = 0;
        }
    }
    return 0;
}`,
    main: r`
int main() {
    int e, a, b;
    scanf("%d %d %d", &n, &e, &m);
    for (int i = 0; i < e; i++) {
        scanf("%d %d", &a, &b);
        g[a][b] = g[b][a] = 1;
    }
    if (!paint(1)) printf("Not possible\n");
    else {
        for (int i = 1; i <= n; i++) printf("%d ", colour[i]);
        printf("\n");
    }
    return 0;
}`,
    tests: ["4 5 3\n1 2\n1 3\n1 4\n2 3\n3 4\n", "3 3 2\n1 2\n2 3\n1 3\n", "5 5 3\n1 2\n2 3\n3 4\n4 5\n5 1\n", "2 0 1\n"],
    hints: ["For vertex k, try each colour from 1 to m. It is fine if no neighbour has it.", "Colour 0 means not coloured yet, so an uncoloured neighbour never clashes.", "If the rest can't be coloured, set colour[k] back to 0 and try the next colour."],
  }),
  c({
    id: "daa-tsp", unit: 4, title: "Travelling salesman by branch and bound", lab: 11, papers: 7,
    ask: "Start at city 0, visit every city once and come back. Print the lowest cost and the first best tour found, trying cities in increasing order. Leave a path as soon as it costs as much as the best tour so far.",
    top: `${IO}\n#define MAX 10\n\nint d[MAX][MAX], n, best = 9999, path[MAX], tour[MAX], used[MAX];`,
    stub: r`
// path[0..k-1] is chosen, and cost is its length
void visit(int k, int cost) {
}`,
    fn: r`
// path[0..k-1] is chosen, and cost is its length
void visit(int k, int cost) {
    if (cost >= best) return;
    if (k == n) {
        cost += d[path[k - 1]][0];
        if (cost < best) {
            best = cost;
            for (int i = 0; i < n; i++) tour[i] = path[i];
        }
        return;
    }
    for (int c = 1; c < n; c++)
        if (!used[c]) {
            used[c] = 1;
            path[k] = c;
            visit(k + 1, cost + d[path[k - 1]][c]);
            used[c] = 0;
        }
}`,
    main: r`
int main() {
    scanf("%d", &n);
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) scanf("%d", &d[i][j]);
    path[0] = 0;
    used[0] = 1;
    visit(1, 0);
    printf("%d\n", best);
    for (int i = 0; i < n; i++) printf("%d ", tour[i]);
    printf("0\n");
    return 0;
}`,
    tests: ["4\n0 10 15 20\n10 0 35 25\n15 35 0 30\n20 25 30 0\n", "4\n0 20 42 35\n20 0 30 34\n42 30 0 12\n35 34 12 0\n", "5\n0 20 30 10 11\n15 0 16 4 2\n3 5 0 2 4\n19 6 18 0 3\n16 4 7 16 0\n", "3\n0 1 2\n1 0 3\n2 3 0\n"],
    hints: ["The bound is the first line: if cost >= best, this path can't win, so go back.", "When all n cities are chosen, add the way home from the last city to city 0. If it is better, keep it.", "Otherwise try every unused city: mark it, go on, then unmark it."],
    exam: "In the exam use the reduced cost matrix as the bound. The third test is the standard 5-city matrix, whose best tour costs 28.",
  }),
  c({
    id: "daa-bfs", unit: 4, title: "Breadth-first search", lab: 12, papers: 2,
    ask: "Print the order in which BFS visits the vertices from a start vertex. Take neighbours in increasing order. Use an array as the queue.",
    top: `${IO}\n#define MAX 20`,
    stub: r`
void bfs(int g[MAX][MAX], int n, int start) {
    int queue[MAX], front = 0, rear = 0, seen[MAX] = {0};
    // write this
}`,
    fn: r`
void bfs(int g[MAX][MAX], int n, int start) {
    int queue[MAX], front = 0, rear = 0, seen[MAX] = {0};
    queue[rear++] = start;
    seen[start] = 1;
    while (front < rear) {
        int v = queue[front++];
        printf("%d ", v);
        for (int i = 0; i < n; i++)
            if (g[v][i] && !seen[i]) {
                seen[i] = 1;
                queue[rear++] = i;
            }
    }
}`,
    main: r`
int main() {
    int n, start, g[MAX][MAX];
    scanf("%d", &n);
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) scanf("%d", &g[i][j]);
    scanf("%d", &start);
    bfs(g, n, start);
    printf("\n");
    return 0;
}`,
    tests: ["5\n0 1 1 0 0\n1 0 0 1 1\n1 0 0 0 1\n0 1 0 0 0\n0 1 1 0 0\n0\n", "4\n0 0 1 0\n0 0 1 1\n1 1 0 0\n0 1 0 0\n3\n", "3\n0 1 0\n1 0 0\n0 0 0\n0\n"],
    hints: ["Put the start in the queue and mark it seen.", "While the queue isn't empty, take one from the front and print it.", "Put each unseen neighbour at the rear. Mark it seen when it goes in, not when it comes out, or it can go in twice."],
    exam: "O(V²) with a matrix, O(V + E) with adjacency lists.",
  }),
  c({
    id: "daa-dfs", unit: 4, title: "Depth-first search", lab: 12, papers: 2,
    ask: "Print the order in which DFS visits the vertices from a start vertex. Take neighbours in increasing order. Use recursion.",
    top: `${IO}\n#define MAX 20\n\nint g[MAX][MAX], seen[MAX], n;`,
    stub: r`
void dfs(int v) {
    // write this
}`,
    fn: r`
void dfs(int v) {
    seen[v] = 1;
    printf("%d ", v);
    for (int i = 0; i < n; i++)
        if (g[v][i] && !seen[i]) dfs(i);
}`,
    main: r`
int main() {
    int start;
    scanf("%d", &n);
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) scanf("%d", &g[i][j]);
    scanf("%d", &start);
    dfs(start);
    printf("\n");
    return 0;
}`,
    tests: ["5\n0 1 1 0 0\n1 0 0 1 1\n1 0 0 0 1\n0 1 0 0 0\n0 1 1 0 0\n0\n", "4\n0 0 1 0\n0 0 1 1\n1 1 0 0\n0 1 0 0\n3\n", "3\n0 1 0\n1 0 0\n0 0 0\n0\n"],
    hints: ["Mark v as seen and print it.", "Then, for each neighbour that isn't seen, call dfs on it straight away."],
  }),
  c({
    id: "daa-floyd", unit: 4, title: "Floyd–Warshall shortest paths", papers: 4,
    ask: "Find the shortest distance between every two vertices. In the matrix, 999 means no edge. Print the final matrix.",
    top: `${IO}\n#define MAX 12`,
    stub: r`
void floyd(int d[MAX][MAX], int n) {
    // write this
}`,
    fn: r`
void floyd(int d[MAX][MAX], int n) {
    for (int k = 0; k < n; k++)
        for (int i = 0; i < n; i++)
            for (int j = 0; j < n; j++)
                if (d[i][k] != 999 && d[k][j] != 999 && d[i][k] + d[k][j] < d[i][j])
                    d[i][j] = d[i][k] + d[k][j];
}`,
    main: r`
int main() {
    int n, d[MAX][MAX];
    scanf("%d", &n);
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) scanf("%d", &d[i][j]);
    floyd(d, n);
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n; j++) printf("%d ", d[i][j]);
        printf("\n");
    }
    return 0;
}`,
    tests: ["4\n0 3 999 7\n8 0 2 999\n5 999 0 1\n2 999 999 0\n", "3\n0 4 11\n6 0 2\n3 999 0\n", "3\n0 1 999\n999 0 -2\n999 999 0\n"],
    hints: ["Three loops, and k, the vertex in between, is the outermost.", "If going through k is shorter, d[i][k] + d[k][j] < d[i][j], use it.", "Skip it when either part is 999, because 999 means there is no way."],
    exam: "O(n³). Putting k in the innermost loop is the usual mistake, and it gives wrong answers.",
  }),
  c({
    id: "daa-bbknap", unit: 4, title: "0/1 knapsack by branch and bound", papers: 1,
    ask: "The items are already sorted by value per kg, biggest first. Print the best value and how many nodes were opened. A node is opened when its weight fits and its bound is more than the best so far.",
    top: `${IO}\n\nint n, w[20], v[20], capacity, best = 0, opened = 0;`,
    stub: r`
// The most this node could reach, filling the rest of the bag with items from i on, cutting the last
double bound(int i, int weight, int value) {
    return 0;
}

void branch(int i, int weight, int value) {
}`,
    fn: r`
// The most this node could reach, filling the rest of the bag with items from i on, cutting the last
double bound(int i, int weight, int value) {
    double b = value;
    while (i < n && weight + w[i] <= capacity) {
        weight += w[i];
        b += v[i];
        i++;
    }
    if (i < n) b += (double)(capacity - weight) * v[i] / w[i];
    return b;
}

void branch(int i, int weight, int value) {
    if (weight > capacity || bound(i, weight, value) <= best) return;
    opened++;
    if (value > best) best = value;
    if (i == n) return;
    branch(i + 1, weight + w[i], value + v[i]);
    branch(i + 1, weight, value);
}`,
    main: r`
int main() {
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d %d", &w[i], &v[i]);
    scanf("%d", &capacity);
    branch(0, 0, 0);
    printf("%d %d\n", best, opened);
    return 0;
}`,
    tests: ["4\n4 40\n7 42\n5 25\n3 12\n10\n", "4\n2 10\n4 10\n6 12\n9 18\n15\n", "3\n1 6\n2 10\n3 12\n5\n"],
    hints: ["bound adds whole items while they fit, then a part of the next one, as in fractional knapsack.", "branch first checks that the weight fits and that the bound beats best. If not, it goes back.", "Then count the node, update best, and branch: first with item i, then without it."],
    exam: "In the exam, draw the tree with the weight, value and bound written on each node.",
  }),

  // Unit 5
  c({
    id: "daa-randquick", unit: 5, title: "Randomised quick sort", lab: 13, papers: 3,
    ask: "Sort the array with quick sort, choosing the pivot at random each time.",
    top: `${IO}\n#include <stdlib.h>\n#include <time.h>`,
    stub: r`
int partition(int a[], int low, int high) {
    // swap a random element into a[high], then partition around it
    return low;
}

void quick_sort(int a[], int low, int high) {
    // write this
}`,
    fn: r`
int partition(int a[], int low, int high) {
    int r = low + rand() % (high - low + 1);
    int t = a[r];
    a[r] = a[high];
    a[high] = t;
    int pivot = a[high], i = low - 1;
    for (int j = low; j < high; j++)
        if (a[j] <= pivot) {
            i++;
            t = a[i];
            a[i] = a[j];
            a[j] = t;
        }
    t = a[i + 1];
    a[i + 1] = a[high];
    a[high] = t;
    return i + 1;
}

void quick_sort(int a[], int low, int high) {
    if (low < high) {
        int p = partition(a, low, high);
        quick_sort(a, low, p - 1);
        quick_sort(a, p + 1, high);
    }
}`,
    main: r`
int main() {
    int n, a[100];
    srand(time(NULL));
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    quick_sort(a, 0, n - 1);
    for (int i = 0; i < n; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}`,
    tests: SORTS,
    hints: ["low + rand() % (high - low + 1) gives a random place from low to high.", "Swap that element with a[high], and use a[high] as the pivot.", "i marks the end of the small ones. When a[j] <= pivot, move i up one and swap. At the end the pivot goes to i + 1."],
    exam: "Expected O(n log n) for every input. O(n²) is still possible, and no single input causes it every time.",
  }),
  c({
    id: "daa-hiring", unit: 5, title: "The hiring problem", papers: 1,
    ask: "Candidates come one by one with a score. Hire a candidate who is better than everyone before. Print how many times you hire.",
    stub: r`
int hire(int score[], int n) {
    // write this
    return 0;
}`,
    fn: r`
int hire(int score[], int n) {
    int best = -1, hired = 0;
    for (int i = 0; i < n; i++)
        if (best == -1 || score[i] > score[best]) {
            best = i;
            hired++;
        }
    return hired;
}`,
    main: arrayMain(r`printf("%d\n", hire(a, n));`),
    tests: ["6\n5 2 8 4 9 1\n", "5\n1 2 3 4 5\n", "5\n9 8 7 6 5\n", "1\n3\n"],
    hints: ["The first candidate is always hired.", "After that, hire only when the score beats the best one so far, and count it."],
    exam: "In the worst case you hire n times. If the order is random, the expected number is about ln n.",
  }),
  c({
    id: "daa-naive", unit: 5, title: "Naive string matching", lab: 14, papers: 1,
    ask: "Print every shift where the pattern is found in the text, counting from 0, or -1 if there is none.",
    top: `${IO}\n#include <string.h>`,
    stub: r`
void match(char t[], char p[]) {
    // write this
}`,
    fn: r`
void match(char t[], char p[]) {
    int n = strlen(t), m = strlen(p), found = 0;
    for (int s = 0; s <= n - m; s++) {
        int j = 0;
        while (j < m && t[s + j] == p[j]) j++;
        if (j == m) {
            printf("%d ", s);
            found = 1;
        }
    }
    if (!found) printf("-1");
    printf("\n");
}`,
    main: r`
int main() {
    char t[101], p[101];
    scanf("%100s %100s", t, p);
    match(t, p);
    return 0;
}`,
    tests: ["1432646326 326\n", "aaaaa aa\n", "abcabcabd abd\n", "short longpattern\n", "abc x\n"],
    hints: ["The shift s goes from 0 to n - m.", "At each shift compare letter by letter. If all m letters match, print s."],
    exam: "O((n - m + 1) m) in the worst case.",
  }),
  c({
    id: "daa-rabin", unit: 5, title: "Rabin–Karp with spurious hits", lab: 14, papers: 9,
    ask: "The text and pattern are digits. Use the value of m digits mod q as the hash. Print each valid shift on one line (or -1), then the number of spurious hits.",
    top: `${IO}\n#include <string.h>`,
    stub: r`
void rabin_karp(char t[], char p[], int q) {
    int n = strlen(t), m = strlen(p);
    int h = 1, hp = 0, ht = 0;  // h is 10^(m-1) mod q
    // write this
}`,
    fn: r`
void rabin_karp(char t[], char p[], int q) {
    int n = strlen(t), m = strlen(p);
    int h = 1, hp = 0, ht = 0;  // h is 10^(m-1) mod q
    int found = 0, spurious = 0;
    for (int i = 0; i < m - 1; i++) h = h * 10 % q;
    for (int i = 0; i < m; i++) {
        hp = (hp * 10 + (p[i] - '0')) % q;
        ht = (ht * 10 + (t[i] - '0')) % q;
    }
    for (int s = 0; s <= n - m; s++) {
        if (hp == ht) {
            int j = 0;
            while (j < m && t[s + j] == p[j]) j++;
            if (j == m) {
                printf("%d ", s);
                found = 1;
            } else spurious++;
        }
        if (s < n - m) {
            ht = ((ht - (t[s] - '0') * h) * 10 + (t[s + m] - '0')) % q;
            if (ht < 0) ht += q;
        }
    }
    if (!found) printf("-1");
    printf("\n%d\n", spurious);
}`,
    main: r`
int main() {
    char t[101], p[101];
    int q;
    scanf("%100s %100s %d", t, p, &q);
    rabin_karp(t, p, q);
    return 0;
}`,
    tests: ["1432646326 326 11\n", "3141592653589793 26 11\n", "2359023141526739921 31415 13\n", "111111 11 7\n"],
    hints: ["p[i] - '0' turns a digit character into its number. Work out both hashes for the first m digits.", "When the hashes are equal, compare digit by digit. All equal is a valid shift. Otherwise it is a spurious hit.", "To slide: take off the first digit times h, multiply by 10, add the next digit, and take mod q. If it comes out negative, add q."],
    exam: "Average O(n + m), worst O(nm) when every shift is a hit. The first test is from the Jul 2024 end-sem, with q = 11 chosen here.",
  }),
  c({
    id: "daa-kmp", unit: 5, title: "KMP string matching",
    ask: "Print the prefix table of the pattern on one line, then every shift where it is found on the next, or -1.",
    top: `${IO}\n#include <string.h>`,
    stub: r`
void prefix_table(char p[], int m, int pi[]) {
}

void kmp(char t[], char p[]) {
}`,
    fn: r`
void prefix_table(char p[], int m, int pi[]) {
    int k = 0;
    pi[0] = 0;
    for (int i = 1; i < m; i++) {
        while (k > 0 && p[k] != p[i]) k = pi[k - 1];
        if (p[k] == p[i]) k++;
        pi[i] = k;
    }
}

void kmp(char t[], char p[]) {
    int n = strlen(t), m = strlen(p), pi[101], k = 0, found = 0;
    prefix_table(p, m, pi);
    for (int i = 0; i < m; i++) printf("%d ", pi[i]);
    printf("\n");
    for (int i = 0; i < n; i++) {
        while (k > 0 && p[k] != t[i]) k = pi[k - 1];
        if (p[k] == t[i]) k++;
        if (k == m) {
            printf("%d ", i - m + 1);
            found = 1;
            k = pi[k - 1];
        }
    }
    if (!found) printf("-1");
    printf("\n");
}`,
    main: r`
int main() {
    char t[101], p[101];
    scanf("%100s %100s", t, p);
    kmp(t, p);
    return 0;
}`,
    tests: ["ababcabcabababd ababd\n", "aaaaa aa\n", "abcabcabd abcabd\n", "xyz ab\n"],
    hints: ["pi[i] is the length of the longest start of the pattern that is also an end of p[0..i].", "Keep k, the length matched so far. On a mismatch go back to k = pi[k - 1]. On a match, k++.", "The search is the same loop over the text. When k == m, the shift is i - m + 1, and k goes to pi[k - 1]."],
    exam: "O(n + m), because the text pointer never goes back.",
  }),
  c({
    id: "daa-cover", unit: 5, title: "Vertex cover, approximately", papers: 3,
    ask: "Go through the edges in order. If neither end is in the cover yet, put both in. Print the vertices of the cover in increasing order.",
    stub: r`
void cover(int u[], int v[], int m, int n) {
    // write this
}`,
    fn: r`
void cover(int u[], int v[], int m, int n) {
    int in[50] = {0};
    for (int i = 0; i < m; i++)
        if (!in[u[i]] && !in[v[i]]) {
            in[u[i]] = 1;
            in[v[i]] = 1;
        }
    for (int i = 0; i < n; i++)
        if (in[i]) printf("%d ", i);
    printf("\n");
}`,
    main: r`
int main() {
    int n, m, u[100], v[100];
    scanf("%d %d", &n, &m);
    for (int i = 0; i < m; i++) scanf("%d %d", &u[i], &v[i]);
    cover(u, v, m, n);
    return 0;
}`,
    tests: ["7 8\n0 1\n1 2\n2 3\n2 4\n3 4\n3 5\n3 6\n4 5\n", "4 3\n0 1\n0 2\n0 3\n", "3 0\n"],
    hints: ["Keep an array that says whether each vertex is in the cover.", "Look at each edge once. If one end is already in the cover, the edge is covered, so skip it."],
    exam: "The cover is at most twice the smallest one, so this is a 2-approximation. The exact problem is NP-complete.",
  }),
  c({
    id: "daa-truck", unit: 5, title: "Loading a truck", lab: 15,
    ask: "A truck carries at most W kg. Each crate has a weight and a profit, and can't be split. Compare two ways on one line: the greedy total (best profit per kg first) and the true best.",
    stub: r`
int greedy(int w[], int p[], int n, int W) {
    // take crates by profit per kg while they fit
    return 0;
}

int exact(int w[], int p[], int n, int W) {
    // try every subset, or use a table
    return 0;
}`,
    fn: r`
int greedy(int w[], int p[], int n, int W) {
    int used[20] = {0}, total = 0;
    for (int k = 0; k < n; k++) {
        int best = -1;
        for (int i = 0; i < n; i++)
            if (!used[i] && (best < 0 || p[i] * w[best] > p[best] * w[i])) best = i;
        used[best] = 1;
        if (w[best] <= W) {
            W -= w[best];
            total += p[best];
        }
    }
    return total;
}

int exact(int w[], int p[], int n, int W) {
    int best[1001] = {0};
    for (int i = 0; i < n; i++)
        for (int c = W; c >= w[i]; c--)
            if (best[c - w[i]] + p[i] > best[c]) best[c] = best[c - w[i]] + p[i];
    return best[W];
}`,
    main: r`
int main() {
    int n, W, w[20], p[20];
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d %d", &w[i], &p[i]);
    scanf("%d", &W);
    printf("%d %d\n", greedy(w, p, n, W), exact(w, p, n, W));
    return 0;
}`,
    tests: ["3\n10 60\n20 100\n30 120\n50\n", "4\n5 10\n4 40\n6 30\n3 50\n10\n", "2\n1 2\n10 15\n10\n"],
    hints: ["Greedy: each time pick the unused crate with the best profit per kg, and load it if it still fits.", "To compare p[i] / w[i] with p[b] / w[b] without decimals, compare p[i] * w[b] with p[b] * w[i].", "Exact: best[c] is the most profit in c kg. For each crate, go from c = W down to its weight."],
    exam: "The first test shows why greedy isn't enough: it earns 160, and the best is 220.",
  }),
];
