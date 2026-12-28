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

/** Reads edges `from to` until a blank line, then the start and the goal. */
const READ_GRAPH = r`
def read_graph():
    graph = {}
    while True:
        parts = input().split()
        if not parts:
            return graph
        graph.setdefault(parts[0], []).append(parts[1])
        graph.setdefault(parts[1], [])`;
const READ_COSTS = r`
def read_graph():
    graph = {}
    while True:
        parts = input().split()
        if not parts:
            return graph
        a, b, cost = parts
        graph.setdefault(a, []).append((b, int(cost)))
        graph.setdefault(b, [])`;
const TREE = "1 2\n1 3\n1 4\n2 5\n2 6\n4 7\n4 8\n5 9\n5 10\n7 11\n7 12\n\n";
const SMALL = "A B\nA C\nB D\nB E\nC F\nE G\n\n";
const WEIGHTED = "S A 1\nS G 12\nA B 3\nA C 1\nB D 3\nC D 1\nC G 2\nD G 3\n\n";
const CITIES = "S A 4\nS B 3\nA C 5\nB C 6\nB D 10\nC G 7\nD G 2\n\n";
const PARSE_RULES = r`
def read_rules():
    # "a b -> c" becomes (["a", "b"], "c")
    rules = []
    while True:
        line = input()
        if not line.strip():
            return rules
        left, right = line.split("->")
        rules.append((left.split(), right.strip()))`;
const RULES = "croaks eats_flies -> frog\nchirps sings -> canary\nfrog -> green\ncanary -> yellow\n\n";
const RULES2 = "a b -> c\nc d -> e\ne -> f\nf g -> h\nx -> a\n\n";

export const AI: ProgramProblem[] = [
  // Unit 1
  py({
    id: "ai-tictactoe", unit: 1, title: "Tic-tac-toe: who has won?", papers: 2,
    ask: "The board is three lines of X, O and - for empty. Return \"X\" or \"O\" if one has three in a line, \"Draw\" if the board is full, and \"Playing\" otherwise.",
    stub: r`
def winner(board):
    # board[row][column]
    pass`,
    fn: r`
def winner(board):
    lines = [list(row) for row in board]
    for c in range(3):
        lines.append([board[0][c], board[1][c], board[2][c]])
    lines.append([board[0][0], board[1][1], board[2][2]])
    lines.append([board[0][2], board[1][1], board[2][0]])
    for line in lines:
        if line[0] != "-" and line[0] == line[1] == line[2]:
            return line[0]
    if any("-" in row for row in board):
        return "Playing"
    return "Draw"`,
    main: "print(winner([input().strip() for _ in range(3)]))",
    tests: ["XOX\nOXO\nOOX\n", "XOX\nXOO\nOXX\n", "OOO\nXX-\nX--\n", "XO-\n-X-\n--O\n", "XXO\nXO-\nO--\n", "XO-\nXO-\n-O-\n"],
    hints: ["There are 8 lines: three rows, three columns and two diagonals.", "Put all 8 in a list, and look for one whose three are the same and not -.", "Look for a winner first. Only then check for empty places."],
  }),
  py({
    id: "ai-jugs", unit: 1, title: "Water jug problem", papers: 3,
    ask: "Two jugs hold x and y litres and start empty. Get exactly t litres in either jug in the fewest steps, using BFS. moves() must return the next states in this order: fill the first, fill the second, empty the first, empty the second, pour first into second, pour second into first. Print each state as \"a b\", or \"Not possible\".",
    top: "from collections import deque",
    stub: r`
def moves(a, b, x, y):
    # the six states you can go to from (a, b)
    return []

def solve(x, y, t):
    # return the list of states from (0, 0), or None
    return None`,
    fn: r`
def moves(a, b, x, y):
    # the six states you can go to from (a, b)
    p = min(a, y - b)
    q = min(b, x - a)
    return [(x, b), (a, y), (0, b), (a, 0), (a - p, b + p), (a + q, b - q)]

def solve(x, y, t):
    # return the list of states from (0, 0), or None
    parent = {(0, 0): None}
    queue = deque([(0, 0)])
    while queue:
        state = queue.popleft()
        if t in state:
            path = []
            while state is not None:
                path.append(state)
                state = parent[state]
            return path[::-1]
        for new in moves(*state, x, y):
            if new not in parent:
                parent[new] = state
                queue.append(new)
    return None`,
    main: r`
x, y, t = map(int, input().split())
path = solve(x, y, t)
if path is None:
    print("Not possible")
else:
    for a, b in path:
        print(a, b)`,
    tests: ["4 3 2\n", "5 3 4\n", "3 5 1\n", "4 2 3\n", "7 4 7\n"],
    hints: ["A state is a pair (a, b). Pouring the first into the second moves min(a, y - b) litres.", "BFS: take a state from the front of the queue, and add each new state at the back. parent[new] = state remembers where it came from, and also marks it as seen.", "When t is in the state, follow parent back to (0, 0) and turn the list round."],
    exam: "Write the state space as (a, b), the start as (0, 0), the goal, and the rules as a numbered list. Then show the path.",
  }),
  py({
    id: "ai-missionaries", unit: 1, title: "Missionaries and cannibals", papers: 6,
    ask: "n missionaries and n cannibals must cross a river in a boat that holds two and can't cross empty. On neither bank may cannibals outnumber the missionaries there, unless there are no missionaries on it. Print the fewest crossings, or -1.",
    top: "from collections import deque",
    stub: r`
def safe(m, c, n):
    # m missionaries and c cannibals are on the left bank, and the rest on the right
    pass

def crossings(n):
    return -1`,
    fn: r`
def safe(m, c, n):
    # m missionaries and c cannibals are on the left bank, and the rest on the right
    if m < 0 or c < 0 or m > n or c > n:
        return False
    left = m == 0 or m >= c
    right = n - m == 0 or n - m >= n - c
    return left and right

def crossings(n):
    start = (n, n, 0)               # the last number is the boat: 0 is left, 1 is right
    steps = {start: 0}
    queue = deque([start])
    while queue:
        m, c, boat = state = queue.popleft()
        if state == (0, 0, 1):
            return steps[state]
        way = -1 if boat == 0 else 1
        for dm, dc in [(1, 0), (2, 0), (0, 1), (0, 2), (1, 1)]:
            new = (m + way * dm, c + way * dc, 1 - boat)
            if safe(new[0], new[1], n) and new not in steps:
                steps[new] = steps[state] + 1
                queue.append(new)
    return -1`,
    main: "print(crossings(int(input())))",
    tests: ["3\n", "2\n", "1\n", "4\n"],
    hints: ["A state is (missionaries on the left, cannibals on the left, side of the boat).", "Five loads can cross: one or two missionaries, one or two cannibals, or one of each.", "Going right takes them off the left bank, and coming back adds them. Use BFS, and keep only the safe states you haven't seen."],
    exam: "3 of each takes 11 crossings. With 4 of each and a boat for two, it can't be done.",
  }),
  py({
    id: "ai-tsp", unit: 1, title: "Travelling salesman by trying every tour", papers: 2,
    ask: "Start at city 0, visit all the others and come back. Try every order, and print the lowest cost and that tour. If two tours tie, print the one that comes first in number order.",
    top: "from itertools import permutations",
    stub: r`
def tsp(d):
    # return (cost, tour), where the tour begins and ends with 0
    return 0, [0]`,
    fn: r`
def tsp(d):
    # return (cost, tour), where the tour begins and ends with 0
    best, best_tour = None, None
    for order in permutations(range(1, len(d))):
        tour = [0, *order, 0]
        cost = sum(d[a][b] for a, b in zip(tour, tour[1:]))
        if best is None or cost < best:
            best, best_tour = cost, tour
    return best, best_tour`,
    main: r`
n = int(input())
d = [list(map(int, input().split())) for _ in range(n)]
cost, tour = tsp(d)
print(cost)
print(*tour)`,
    tests: ["4\n0 10 15 20\n10 0 35 25\n15 35 0 30\n20 25 30 0\n", "4\n0 20 42 35\n20 0 30 34\n42 30 0 12\n35 34 12 0\n", "3\n0 5 9\n5 0 2\n9 2 0\n"],
    hints: ["permutations(range(1, n)) gives every order of the other cities.", "Put 0 at both ends, and add up d[a][b] for each pair of neighbours in the tour.", "permutations goes in number order, so with cost < best the first one is kept when two tie."],
    exam: "There are (n - 1)! tours, so this works only for a few cities. That is why heuristics are used.",
  }),

  // Unit 2
  py({
    id: "ai-bfs", unit: 2, title: "Breadth-first search", papers: 11,
    ask: "Print the nodes in the order BFS visits them, stopping when it takes out the goal. Then print the path from the start to the goal. Take children in the order given.",
    top: `from collections import deque\n${READ_GRAPH}`,
    stub: r`
def bfs(graph, start, goal):
    # return (visited order, path)
    return [], []`,
    fn: r`
def bfs(graph, start, goal):
    # return (visited order, path)
    order = []
    parent = {start: None}
    queue = deque([start])
    while queue:
        node = queue.popleft()
        order.append(node)
        if node == goal:
            break
        for child in graph[node]:
            if child not in parent:
                parent[child] = node
                queue.append(child)
    path = []
    node = goal
    while node is not None:
        path.append(node)
        node = parent[node]
    return order, path[::-1]`,
    main: r`
graph = read_graph()
start, goal = input().split()
order, path = bfs(graph, start, goal)
print(*order)
print(*path)`,
    tests: [`${TREE}1 12\n`, `${SMALL}A G\n`, `${SMALL}A A\n`, "S A\nS B\nA C\nB C\nC G\nB G\n\nS G\n"],
    hints: ["Use a queue: popleft() takes from the front, and append() adds at the back.", "parent[child] = node marks a child as seen, and remembers the way back.", "To get the path, go from the goal up through parent to the start, then turn it round with [::-1]."],
    exam: "Complete, and best when every step costs the same. Time and space are O(b^d).",
  }),
  py({
    id: "ai-dfs", unit: 2, title: "Depth-first search", papers: 7,
    ask: "Print the nodes in the order DFS visits them, stopping at the goal. Take children in the order given. Use a stack and not recursion.",
    top: READ_GRAPH,
    stub: r`
def dfs(graph, start, goal):
    # return the visited order
    return []`,
    fn: r`
def dfs(graph, start, goal):
    # return the visited order
    order = []
    stack = [start]
    while stack:
        node = stack.pop()
        if node in order:
            continue
        order.append(node)
        if node == goal:
            break
        for child in reversed(graph[node]):
            if child not in order:
                stack.append(child)
    return order`,
    main: r`
graph = read_graph()
start, goal = input().split()
print(*dfs(graph, start, goal))`,
    tests: [`${TREE}1 12\n`, `${SMALL}A G\n`, "S A\nS G\nA B\nA C\nB D\nC D\nC G\nD G\n\nS G\n", `${SMALL}A F\n`],
    hints: ["pop() takes the last one added, which makes the list a stack.", "Push the children in reverse order, so that the first child comes out first.", "A node can be pushed twice through two parents, so skip it if it is already in order."],
    exam: "Space is only O(bm). It can go down a long wrong branch, so it isn't always complete, and the path it finds may not be the best.",
  }),
  py({
    id: "ai-dls", unit: 2, title: "Depth-limited search", papers: 1,
    ask: "Do DFS and never go deeper than the limit. The start is at depth 0. Print the path to the goal, or \"Cutoff\" if it isn't found within the limit. The graph is a tree.",
    top: READ_GRAPH,
    stub: r`
def dls(graph, node, goal, limit):
    # return the path as a list, or None
    return None`,
    fn: r`
def dls(graph, node, goal, limit):
    # return the path as a list, or None
    if node == goal:
        return [node]
    if limit == 0:
        return None
    for child in graph[node]:
        path = dls(graph, child, goal, limit - 1)
        if path is not None:
            return [node] + path
    return None`,
    main: r`
graph = read_graph()
start, goal, limit = input().split()
path = dls(graph, start, goal, int(limit))
print("Cutoff" if path is None else " ".join(path))`,
    tests: [`${TREE}1 12 3\n`, `${TREE}1 12 2\n`, `${SMALL}A G 3\n`, `${SMALL}A A 0\n`, `${SMALL}A F 1\n`],
    hints: ["Recursion suits this: each call goes one level down with limit - 1.", "First check whether this is the goal, and only then whether the limit is 0.", "When a child returns a path, put this node in front of it."],
  }),
  py({
    id: "ai-ids", unit: 2, title: "Iterative deepening search", papers: 3,
    ask: "Run depth-limited DFS with limit 0, then 1, then 2, until the goal is found. For each limit print the nodes visited on one line, stopping at the goal. The graph is a tree, and the goal is always in it.",
    top: READ_GRAPH,
    stub: r`
def visit(graph, node, goal, limit, order):
    # add nodes to order, and return True if the goal is found
    return False

def ids(graph, start, goal):
    pass`,
    fn: r`
def visit(graph, node, goal, limit, order):
    # add nodes to order, and return True if the goal is found
    order.append(node)
    if node == goal:
        return True
    if limit > 0:
        for child in graph[node]:
            if visit(graph, child, goal, limit - 1, order):
                return True
    return False

def ids(graph, start, goal):
    limit = 0
    found = False
    while not found:
        order = []
        found = visit(graph, start, goal, limit, order)
        print(*order)
        limit += 1`,
    main: r`
graph = read_graph()
start, goal = input().split()
ids(graph, start, goal)`,
    tests: [`${TREE}1 12\n`, `${SMALL}A G\n`, `${SMALL}A A\n`, `${SMALL}A C\n`],
    hints: ["visit is DFS with a limit. It adds the node to order before anything else.", "Return True as soon as a child returns True, so that nothing more is visited.", "ids starts a new, empty order for each limit."],
    exam: "It finds the shallowest goal, as BFS does, with the small memory of DFS. The Dec 2023 paper asked for BFS and this on the first tree.",
  }),
  py({
    id: "ai-ucs", unit: 2, title: "Uniform cost search", papers: 8,
    ask: "Always go on from the cheapest path so far. Print the total cost and then the path from start to goal, or \"No path\".",
    top: `import heapq\n${READ_COSTS}`,
    stub: r`
def ucs(graph, start, goal):
    # return (cost, path), or None
    return None`,
    fn: r`
def ucs(graph, start, goal):
    # return (cost, path), or None
    heap = [(0, [start])]
    done = set()
    while heap:
        cost, path = heapq.heappop(heap)
        node = path[-1]
        if node == goal:
            return cost, path
        if node in done:
            continue
        done.add(node)
        for child, step in graph[node]:
            if child not in done:
                heapq.heappush(heap, (cost + step, path + [child]))
    return None`,
    main: r`
graph = read_graph()
start, goal = input().split()
answer = ucs(graph, start, goal)
if answer is None:
    print("No path")
else:
    print(answer[0])
    print(*answer[1])`,
    tests: [`${WEIGHTED}S G\n`, `${CITIES}S G\n`, "A B 1\nC D 1\n\nA D\n", "S A 1\nS B 5\nA B 2\nB G 1\nA G 9\n\nS G\n"],
    hints: ["heapq keeps the smallest item first. Push (cost, path), so that the cheapest path comes out.", "Check for the goal when a path comes out, not when it goes in. A cheaper way may still be waiting.", "Once a node has come out, its cheapest cost is known, so skip it the next time."],
    exam: "It is Dijkstra's algorithm that stops at the goal. It is optimal when no step costs less than 0.",
  }),
  py({
    id: "ai-greedy", unit: 2, title: "Greedy best-first search", papers: 2,
    ask: "Always go on from the node with the smallest h. The first lines are edges with costs. After a blank line come the h values, and then the start and goal. Print the path found and its cost.",
    top: `import heapq\n${READ_COSTS}\n${r`
def read_h():
    h = {}
    while True:
        parts = input().split()
        if not parts:
            return h
        h[parts[0]] = int(parts[1])`}`,
    stub: r`
def greedy(graph, h, start, goal):
    # return (path, cost)
    return [], 0`,
    fn: r`
def greedy(graph, h, start, goal):
    # return (path, cost)
    heap = [(h[start], [start], 0)]
    done = set()
    while heap:
        _, path, cost = heapq.heappop(heap)
        node = path[-1]
        if node == goal:
            return path, cost
        if node in done:
            continue
        done.add(node)
        for child, step in graph[node]:
            if child not in done:
                heapq.heappush(heap, (h[child], path + [child], cost + step))
    return [], 0`,
    main: r`
graph = read_graph()
h = read_h()
start, goal = input().split()
path, cost = greedy(graph, h, start, goal)
print(*path)
print(cost)`,
    tests: [`${CITIES}S 10\nA 9\nB 8\nC 6\nD 2\nG 0\n\nS G\n`, "S A 2\nS B 3\nA G 9\nB C 1\nC G 1\n\nS 5\nA 1\nB 3\nC 2\nG 0\n\nS G\n"],
    hints: ["It is the same loop as uniform cost search. Only what you sort by changes.", "Push (h[child], path, cost), so that the smallest h comes out first.", "Add up the cost on the way. It isn't used for choosing."],
    exam: "It is quick and not optimal, because it forgets what the path has cost so far. The second test shows that.",
  }),
  py({
    id: "ai-astar", unit: 2, title: "A* search", papers: 8,
    ask: "Always go on from the smallest f = g + h, where g is the cost so far. The input is edges, h values, then the start and goal. Print the nodes in the order they are expanded (the goal last), then the path, then its cost. No two f values tie.",
    top: `import heapq\n${READ_COSTS}\n${r`
def read_h():
    h = {}
    while True:
        parts = input().split()
        if not parts:
            return h
        h[parts[0]] = int(parts[1])`}`,
    stub: r`
def astar(graph, h, start, goal):
    # return (expanded, path, cost)
    return [], [], 0`,
    fn: r`
def astar(graph, h, start, goal):
    # return (expanded, path, cost)
    heap = [(h[start], 0, [start])]
    expanded = []
    while heap:
        f, g, path = heapq.heappop(heap)
        node = path[-1]
        if node in expanded:
            continue
        expanded.append(node)
        if node == goal:
            return expanded, path, g
        for child, step in graph[node]:
            if child not in expanded:
                new_g = g + step
                heapq.heappush(heap, (new_g + h[child], new_g, path + [child]))
    return expanded, [], 0`,
    main: r`
graph = read_graph()
h = read_h()
start, goal = input().split()
expanded, path, cost = astar(graph, h, start, goal)
print(*expanded)
print(*path)
print(cost)`,
    tests: ["S A 1\nS B 4\nA B 2\nA C 5\nA D 12\nB C 2\nC D 3\n\nS 7\nA 6\nB 4\nC 2\nD 0\n\nS D\n", `${CITIES}S 11\nA 9\nB 9\nC 5\nD 2\nG 0\n\nS G\n`, "S A 2\nS B 3\nA G 9\nB C 1\nC G 1\n\nS 4\nA 4\nB 2\nC 1\nG 0\n\nS G\n"],
    hints: ["Keep three things in the heap: f, g and the path. f must be first, because the heap sorts by it.", "For a child, new g = g + step, and f = new g + h[child].", "Never add h values together. h belongs only to the last node of the path."],
    exam: "A* gives the best path when h is admissible, which means it never says more than the true cost.",
  }),
  py({
    id: "ai-puzzle", unit: 2, title: "8-puzzle with A*", papers: 5,
    ask: "Three lines give the start and three more the goal, with 0 for the blank. Print the fewest moves. Use A* with the Manhattan distance as h.",
    top: "import heapq",
    stub: r`
def h(state, goal):
    # the sum, over tiles 1 to 8, of rows plus columns away from the goal place
    return 0

def neighbours(state):
    # the states after sliding one tile into the blank
    return []

def solve(start, goal):
    return -1`,
    fn: r`
def h(state, goal):
    # the sum, over tiles 1 to 8, of rows plus columns away from the goal place
    total = 0
    for i, tile in enumerate(state):
        if tile != 0:
            j = goal.index(tile)
            total += abs(i // 3 - j // 3) + abs(i % 3 - j % 3)
    return total

def neighbours(state):
    # the states after sliding one tile into the blank
    blank = state.index(0)
    row, col = blank // 3, blank % 3
    out = []
    for r, c in [(row - 1, col), (row + 1, col), (row, col - 1), (row, col + 1)]:
        if 0 <= r < 3 and 0 <= c < 3:
            new = list(state)
            other = r * 3 + c
            new[blank], new[other] = new[other], new[blank]
            out.append(tuple(new))
    return out

def solve(start, goal):
    heap = [(h(start, goal), 0, start)]
    best = {start: 0}
    while heap:
        f, g, state = heapq.heappop(heap)
        if state == goal:
            return g
        for new in neighbours(state):
            if new not in best or g + 1 < best[new]:
                best[new] = g + 1
                heapq.heappush(heap, (g + 1 + h(new, goal), g + 1, new))
    return -1`,
    main: r`
def read_board():
    return tuple(int(x) for _ in range(3) for x in input().split())

start = read_board()
goal = read_board()
print(solve(start, goal))`,
    tests: ["2 8 3\n1 6 4\n7 0 5\n1 2 3\n8 0 4\n7 6 5\n", "1 2 3\n4 0 6\n7 5 8\n1 2 3\n4 5 6\n7 8 0\n", "1 2 3\n4 5 6\n7 8 0\n1 2 3\n4 5 6\n7 8 0\n", "1 3 6\n5 0 2\n4 7 8\n1 2 3\n4 5 6\n7 8 0\n"],
    hints: ["Keep the board as a tuple of 9. Place i is row i // 3 and column i % 3.", "goal.index(tile) is where a tile belongs. Its distance is the rows apart plus the columns apart. Don't count the blank.", "neighbours swaps the blank with the tile above, below, left or right, if there is one. Every move costs 1."],
    exam: "Manhattan distance never overestimates, because each move takes one tile one step.",
  }),

  // Unit 3
  py({
    id: "ai-minimax", unit: 3, title: "Minimax", papers: 12,
    ask: "The game tree has two choices at every step. You are given its leaves from left to right, and MAX moves at the root. Print the value of every node, level by level: the root on the first line, its children on the next, and so on, without the leaves.",
    stub: r`
def minimax(leaves):
    # return the levels above the leaves, root first: [[root], [left, right], ...]
    return []`,
    fn: r`
def minimax(leaves):
    # return the levels above the leaves, root first: [[root], [left, right], ...]
    depth = 0
    while 2 ** depth < len(leaves):
        depth += 1
    levels = []
    values = leaves
    for d in range(depth - 1, -1, -1):
        pick = max if d % 2 == 0 else min
        values = [pick(values[i], values[i + 1]) for i in range(0, len(values), 2)]
        levels.insert(0, values)
    return levels`,
    main: r`
for level in minimax(list(map(int, input().split()))):
    print(*level)`,
    tests: ["3 5 2 9\n", "3 5 6 9 1 2 0 -1\n", "10 7\n", "8 5 6 -4 3 8 4 -6 1 0 5 2 -1 3 7 9\n"],
    hints: ["Work from the leaves up: take the values two at a time, and keep the smaller or the bigger.", "The root is level 0 and is MAX, level 1 is MIN, and they take turns. So find the depth first.", "len(leaves) = 2 to the power depth."],
    exam: "O(b^m) time. In the exam write the value on each node, and mark each level MAX or MIN.",
  }),
  py({
    id: "ai-alphabeta", unit: 3, title: "Alpha-beta pruning", papers: 15,
    ask: "It is the same kind of tree, with two choices, leaves from left to right, and MAX at the root. Print the value of the root, then the leaves that were never looked at, or \"None\". Prune when alpha >= beta.",
    stub: r`
seen = []

def alphabeta(leaves, low, high, alpha, beta, is_max):
    # the value of the node above leaves[low:high]
    # add every leaf you look at to seen, as its position
    return 0`,
    fn: r`
seen = []

def alphabeta(leaves, low, high, alpha, beta, is_max):
    # the value of the node above leaves[low:high]
    # add every leaf you look at to seen, as its position
    if high - low == 1:
        seen.append(low)
        return leaves[low]
    mid = (low + high) // 2
    best = float("-inf") if is_max else float("inf")
    for a, b in [(low, mid), (mid, high)]:
        value = alphabeta(leaves, a, b, alpha, beta, not is_max)
        if is_max:
            best = max(best, value)
            alpha = max(alpha, best)
        else:
            best = min(best, value)
            beta = min(beta, best)
        if alpha >= beta:
            break
    return best`,
    main: r`
leaves = list(map(int, input().split()))
print(alphabeta(leaves, 0, len(leaves), float("-inf"), float("inf"), True))
pruned = [str(v) for i, v in enumerate(leaves) if i not in seen]
print(" ".join(pruned) or "None")`,
    tests: ["3 5 6 9 1 2 0 -1\n", "3 5 2 9\n", "1 2 3 4\n", "8 5 6 -4 3 8 4 -6 1 0 5 2 -1 3 7 9\n", "10 7\n"],
    hints: ["alpha is the best MAX can be sure of so far, and beta the best for MIN. Both are handed down to the children.", "At a MAX node: best = max(best, value), then alpha = max(alpha, best). A MIN node does the same with min and beta.", "After each child, if alpha >= beta, stop. The other child isn't needed."],
    exam: "The answer is always the same as minimax. With the best order of moves, it looks at about O(b^(m/2)) nodes.",
  }),
  py({
    id: "ai-colouring", unit: 3, title: "Map colouring as a CSP", papers: 4,
    ask: "Colour the regions so that neighbours differ. Take regions in the order given and colours in the order given, and go back when stuck. Print \"region colour\" for each, or \"No solution\".",
    stub: r`
def colour(regions, neighbours, colours, done):
    # done is a dictionary, region -> colour. Return it when it is full, or None
    return None`,
    fn: r`
def colour(regions, neighbours, colours, done):
    # done is a dictionary, region -> colour. Return it when it is full, or None
    if len(done) == len(regions):
        return done
    region = regions[len(done)]
    for c in colours:
        if all(done.get(n) != c for n in neighbours[region]):
            done[region] = c
            if colour(regions, neighbours, colours, done):
                return done
            del done[region]
    return None`,
    main: r`
regions = input().split()
colours = input().split()
neighbours = {r: [] for r in regions}
while True:
    pair = input().split()
    if not pair:
        break
    a, b = pair
    neighbours[a].append(b)
    neighbours[b].append(a)
answer = colour(regions, neighbours, colours, {})
if answer is None:
    print("No solution")
else:
    for r in regions:
        print(r, answer[r])`,
    tests: ["WA NT SA Q NSW V T\nred green blue\nWA NT\nWA SA\nNT SA\nNT Q\nSA Q\nSA NSW\nSA V\nQ NSW\nNSW V\n\n", "A B C\nred green\nA B\nB C\nA C\n\n", "A B C D\nred green blue\nA B\nC D\nA D\nB D\nA C\n\n", "P\nred\n\n"],
    hints: ["The next region is regions[len(done)].", "A colour is fine if no neighbour already has it. done.get(n) is None for a region with no colour yet.", "If the rest can't be coloured, take the colour away with del done[region], and try the next one."],
    exam: "State it as a CSP first: the variables are the regions, the domain is the colours, and the constraints are that neighbours differ.",
  }),
  py({
    id: "ai-crypt", unit: 3, title: "Cryptarithmetic", papers: 1,
    ask: "Each letter is a different digit, and no word starts with 0. Given a sum like TO GO OUT, meaning TO + GO = OUT, print each letter in alphabetical order with its digit, or \"No solution\". There is never more than one answer in the tests.",
    top: "from itertools import permutations",
    stub: r`
def value(word, digit):
    # digit is a dictionary, letter -> number
    return 0

def solve(a, b, total):
    # return the dictionary, or None
    return None`,
    fn: r`
def value(word, digit):
    # digit is a dictionary, letter -> number
    n = 0
    for letter in word:
        n = n * 10 + digit[letter]
    return n

def solve(a, b, total):
    # return the dictionary, or None
    letters = sorted(set(a + b + total))
    for digits in permutations(range(10), len(letters)):
        digit = dict(zip(letters, digits))
        if 0 in (digit[a[0]], digit[b[0]], digit[total[0]]):
            continue
        if value(a, digit) + value(b, digit) == value(total, digit):
            return digit
    return None`,
    main: r`
a, b, total = input().split()
answer = solve(a, b, total)
if answer is None:
    print("No solution")
else:
    for letter in sorted(answer):
        print(letter, answer[letter])`,
    tests: ["TO GO OUT\n", "AS A MOM\n", "I BB ILL\n", "A A A\n"],
    hints: ["value goes through the word from the left: n = n * 10 + the digit of the letter.", "permutations(range(10), k) gives every way to give k letters different digits.", "Make a dictionary with dict(zip(letters, digits)), skip it if a word starts with 0, and check the sum."],
    exam: "SEND + MORE = MONEY has 8 letters, so 1.8 million ways. By hand, reason with carries: M = 1, S = 9, O = 0, which gives 9567 + 1085 = 10652.",
  }),
  py({
    id: "ai-vacuum", unit: 3, title: "A vacuum cleaner agent", papers: 1,
    ask: "There are two rooms, A and B. A simple reflex agent sees only where it is and whether that room is dirty. It sucks if it is dirty, and otherwise goes to the other room. Print its first n actions: Suck, Right or Left. Rooms stay clean once cleaned.",
    stub: r`
def agent(place, dirty):
    # decide from what it sees now, and nothing else
    pass`,
    fn: r`
def agent(place, dirty):
    # decide from what it sees now, and nothing else
    if dirty:
        return "Suck"
    if place == "A":
        return "Right"
    return "Left"`,
    main: r`
place, a, b, n = input().split()
room = {"A": a == "dirty", "B": b == "dirty"}
for _ in range(int(n)):
    action = agent(place, room[place])
    print(action)
    if action == "Suck":
        room[place] = False
    elif action == "Right":
        place = "B"
    elif action == "Left":
        place = "A"`,
    tests: ["A dirty dirty 4\n", "B clean dirty 3\n", "A clean clean 4\n"],
    hints: ["Three rules are enough: if dirty, if in A, if in B.", "Look at dirty first."],
    exam: "It never stops, even when both rooms are clean, because it remembers nothing. A model-based agent would.",
  }),

  // Unit 4
  py({
    id: "ai-truth", unit: 4, title: "Truth table", papers: 7,
    ask: "Given a formula in P, Q and R, with implies(a, b) for →, say whether it is a \"Tautology\" (always true), a \"Contradiction\" (never true) or a \"Contingency\". First print the number of rows where it is true.",
    top: r`
from itertools import product

def holds(formula, row):
    # row is like {"P": True, "Q": False, "R": True}
    return bool(eval(formula, {"implies": lambda a, b: (not a) or b, **row}))`,
    stub: r`
def classify(formula):
    # return (number of true rows, kind)
    return 0, ""`,
    fn: r`
def classify(formula):
    # return (number of true rows, kind)
    results = []
    for p, q, r in product([True, False], repeat=3):
        results.append(holds(formula, {"P": p, "Q": q, "R": r}))
    true = sum(results)
    if true == len(results):
        return true, "Tautology"
    if true == 0:
        return true, "Contradiction"
    return true, "Contingency"`,
    main: "print(*classify(input()))",
    tests: ["implies(P and implies(P, Q), Q)\n", "P and not P\n", "implies(P, Q)\n", "implies(P, Q) == implies(not Q, not P)\n", "(P or Q) and not R\n"],
    hints: ["product([True, False], repeat=3) gives all 8 rows for P, Q and R.", "Call holds for each row, and count how many are true. sum() counts True as 1.", "All 8 is a tautology, none is a contradiction, and anything else is a contingency."],
    exam: "P → Q is false only when P is true and Q is false. The first test is modus ponens.",
  }),
  py({
    id: "ai-unify", unit: 4, title: "Unification", papers: 11,
    ask: "Words that start with a small letter and have no brackets are variables. Constants start with a capital. Print the substitution that makes the two terms equal, one \"variable / value\" on each line in alphabetical order, or \"Fail\". Do the occurs check too: x can't be put equal to F(x).",
    top: r`
import re

def parse(text):
    # "Knows(John, x)" becomes ["Knows", "John", "x"], and a plain word stays as it is
    words = re.findall(r"\w+|[(),]", text)
    def term():
        name = words.pop(0)
        if words and words[0] == "(":
            parts = [name]
            while words.pop(0) != ")":
                parts.append(term())
            return parts
        return name
    return term()

def show(t):
    return t if isinstance(t, str) else t[0] + "(" + ",".join(map(show, t[1:])) + ")"

def is_variable(t):
    return isinstance(t, str) and t[0].islower()`,
    stub: r`
def replace(t, subs):
    # put the values of the variables into t, all the way down
    return t

def unify(a, b, subs):
    # return the substitution as a dictionary, or None
    return None`,
    fn: r`
def replace(t, subs):
    # put the values of the variables into t, all the way down
    if is_variable(t):
        return replace(subs[t], subs) if t in subs else t
    if isinstance(t, str):
        return t
    return [t[0]] + [replace(part, subs) for part in t[1:]]

def occurs(v, t):
    return v == t or (isinstance(t, list) and any(occurs(v, part) for part in t[1:]))

def unify(a, b, subs):
    # return the substitution as a dictionary, or None
    a, b = replace(a, subs), replace(b, subs)
    if a == b:
        return subs
    if is_variable(a):
        return None if occurs(a, b) else {**subs, a: b}
    if is_variable(b):
        return unify(b, a, subs)
    if isinstance(a, str) or isinstance(b, str) or a[0] != b[0] or len(a) != len(b):
        return None
    for x, y in zip(a[1:], b[1:]):
        subs = unify(x, y, subs)
        if subs is None:
            return None
    return subs`,
    main: r`
subs = unify(parse(input()), parse(input()), {})
if subs is None:
    print("Fail")
else:
    for v in sorted(subs):
        print(v, "/", show(replace(v, subs)))`,
    tests: ["Knows(John, x)\nKnows(John, Jane)\n", "Knows(John, x)\nKnows(y, Mother(y))\n", "Knows(John, x)\nKnows(x, Elizabeth)\n", "P(x)\nP(F(x))\n", "Q(A, G(x, A), F(y))\nQ(A, G(F(B), A), x)\n", "Likes(x, Food)\nHates(x, Food)\n"],
    hints: ["Before comparing, put in what is already known: a = replace(a, subs), and the same for b.", "If one is a variable, join it to the other, unless it appears inside it. If both are functions, the names and the number of parts must match.", "Then unify the parts one by one, and hand on the substitution each time."],
    exam: "The third test fails because x would have to be both John and Elizabeth. Renaming the variables of one sentence first (standardising apart) avoids that.",
  }),
  py({
    id: "ai-resolution", unit: 4, title: "Proof by resolution", papers: 5,
    ask: "Each line is a clause: literals with \"or\" between them, and ~ for not. After a blank line comes one literal to prove. Add its negation, and resolve until the empty clause appears. Print \"Proved\" or \"Not proved\".",
    top: r`
from itertools import combinations

def negate(literal):
    return literal[1:] if literal[0] == "~" else "~" + literal`,
    stub: r`
def resolve(a, b):
    # a and b are frozensets of literals. Return every clause they give together
    return []

def prove(clauses, goal):
    return False`,
    fn: r`
def resolve(a, b):
    # a and b are frozensets of literals. Return every clause they give together
    out = []
    for literal in a:
        if negate(literal) in b:
            out.append((a - {literal}) | (b - {negate(literal)}))
    return out

def prove(clauses, goal):
    known = set(clauses) | {frozenset([negate(goal)])}
    while True:
        new = set()
        for a, b in combinations(known, 2):
            for clause in resolve(a, b):
                if not clause:
                    return True
                new.add(clause)
        if new <= known:
            return False
        known |= new`,
    main: r`
clauses = []
while True:
    line = input().strip()
    if not line:
        break
    clauses.append(frozenset(part.strip() for part in line.split(" or ")))
print("Proved" if prove(clauses, input().strip()) else "Not proved")`,
    tests: ["~P or Q\nP\n\nQ\n", "~P or Q\nQ\n\nP\n", "~Rain or Wet\n~Wet or Slippery\nRain\n\nSlippery\n", "P or Q\n~P or R\n~Q or R\n\nR\n", "A or B\n\nA\n"],
    hints: ["Two clauses resolve when one has a literal and the other has its negation. Take out those two, and join what is left.", "Begin with all the clauses and the negation of the goal.", "Resolve every pair. An empty clause means proved. If nothing new came out, it can't be proved."],
    exam: "In the exam: change to CNF, negate the goal, then draw the resolution tree down to the empty clause.",
  }),
  py({
    id: "ai-forward", unit: 4, title: "Forward chaining", papers: 2,
    ask: "Rules look like: a b -> c. After a blank line come the known facts. Go through the rules in order again and again, and fire each one whose left side is known. Print the new facts in the order they are found, or \"Nothing new\".",
    top: PARSE_RULES,
    stub: r`
def forward(rules, facts):
    # return the list of new facts, in order
    return []`,
    fn: r`
def forward(rules, facts):
    # return the list of new facts, in order
    known = set(facts)
    new = []
    changed = True
    while changed:
        changed = False
        for needs, gives in rules:
            if gives not in known and all(n in known for n in needs):
                known.add(gives)
                new.append(gives)
                changed = True
    return new`,
    main: r`
rules = read_rules()
print(" ".join(forward(rules, input().split())) or "Nothing new")`,
    tests: [`${RULES}croaks eats_flies\n`, `${RULES}chirps\n`, `${RULES2}x b d g\n`, `${RULES2}a b\n`],
    hints: ["A rule fires if everything on its left is known and its right side isn't known yet.", "One pass isn't enough, because a new fact can make an earlier rule fire. Repeat until a pass changes nothing."],
    exam: "Forward chaining is driven by data. It starts from the facts and works towards the goal.",
  }),
  py({
    id: "ai-backward", unit: 4, title: "Backward chaining", papers: 2,
    ask: "With the same kind of rules, start from a goal and work back to the facts. After the rules come the facts, and then the goal. Print \"Yes\" or \"No\". Rules may go round in a circle, so don't chase the same goal twice on one path.",
    top: PARSE_RULES,
    stub: r`
def prove(goal, rules, facts, trying):
    # trying holds the goals already being proved on this path
    return False`,
    fn: r`
def prove(goal, rules, facts, trying):
    # trying holds the goals already being proved on this path
    if goal in facts:
        return True
    if goal in trying:
        return False
    for needs, gives in rules:
        if gives == goal and all(prove(n, rules, facts, trying | {goal}) for n in needs):
            return True
    return False`,
    main: r`
rules = read_rules()
facts = set(input().split())
print("Yes" if prove(input().strip(), rules, facts, frozenset()) else "No")`,
    tests: [`${RULES}croaks eats_flies\ngreen\n`, `${RULES}croaks eats_flies\nyellow\n`, `${RULES2}x b d g\nh\n`, "a -> b\nb -> a\n\nc\na\n", "a -> b\nb -> a\nc -> a\n\nc\nb\n"],
    hints: ["A goal is proved if it is a fact.", "Otherwise find a rule that gives it, and prove everything on the left of that rule.", "If the goal is already in trying, you have come round in a circle, so return False."],
    exam: "Backward chaining is driven by the goal. Prolog and most diagnosis systems work this way.",
  }),
  py({
    id: "ai-wumpus", unit: 4, title: "Wumpus world: safe squares", papers: 7,
    ask: "The cave is n × n. For each square visited you are told whether it had a breeze (B), a stench (S), both (BS) or nothing (-). A pit makes a breeze in every square next to it, and the wumpus makes a stench. Print the squares next to the visited ones that must be safe and aren't visited yet, by x and then y, or \"None\".",
    stub: r`
def neighbours(x, y, n):
    # the squares up, down, left and right that are inside 1..n
    return []

def safe_squares(n, visited):
    # visited is a dictionary, (x, y) -> what was noticed there
    return []`,
    fn: r`
def neighbours(x, y, n):
    # the squares up, down, left and right that are inside 1..n
    near = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
    return [(a, b) for a, b in near if 1 <= a <= n and 1 <= b <= n]

def safe_squares(n, visited):
    # visited is a dictionary, (x, y) -> what was noticed there
    no_pit, no_wumpus = set(), set()
    for (x, y), noticed in visited.items():
        if "B" not in noticed:
            no_pit.update(neighbours(x, y, n))
        if "S" not in noticed:
            no_wumpus.update(neighbours(x, y, n))
    return sorted((no_pit & no_wumpus) - set(visited))`,
    main: r`
n = int(input())
visited = {}
while True:
    parts = input().split()
    if not parts:
        break
    visited[(int(parts[0]), int(parts[1]))] = parts[2]
squares = safe_squares(n, visited)
if not squares:
    print("None")
for x, y in squares:
    print(x, y)`,
    tests: ["4\n1 1 -\n\n", "4\n1 1 -\n2 1 B\n\n", "4\n1 1 -\n2 1 B\n1 2 S\n\n", "4\n1 1 -\n2 1 -\n2 2 -\n\n"],
    hints: ["No breeze in a square means that none of its neighbours is a pit. No stench means that none of them has the wumpus.", "Keep two sets, one for no pit and one for no wumpus. A square is safe when it is in both.", "& gives what is in both sets. Then take away the visited squares."],
    exam: "The third test is the usual figure. (2,1) has only a breeze and (1,2) only a stench, so (2,2) is safe, the pit is in (3,1) and the wumpus is in (1,3).",
  }),
  py({
    id: "ai-bayes", unit: 4, title: "Bayes' rule", papers: 1,
    ask: "A test finds a disease in a fraction p of those who have it, and wrongly in a fraction q of those who don't. A fraction d of people have the disease. Given d, p and q, print the chance that someone who tests positive has it, with 4 decimals.",
    stub: r`
def posterior(d, p, q):
    return 0`,
    fn: r`
def posterior(d, p, q):
    positive = d * p + (1 - d) * q
    return d * p / positive`,
    main: r`
d, p, q = map(float, input().split())
print(f"{posterior(d, p, q):.4f}")`,
    tests: ["0.01 0.99 0.05\n", "0.5 0.8 0.2\n", "0.001 1 0.01\n"],
    hints: ["A positive test can come from someone with the disease, d × p, or from someone without it, (1 - d) × q.", "Divide the first by the sum of both."],
    exam: "With a rare disease most positive results are false. In the first test the chance is only about 1 in 6.",
  }),

  // Unit 5
  py({
    id: "ai-blocks", unit: 5, title: "Blocks world", papers: 2,
    ask: "Each line is one stack, from the table up. After a blank line comes the goal in the same form. One move takes a top block and puts it on another stack or on the table. Print the fewest moves. The order of the stacks doesn't matter.",
    top: r`
from collections import deque

def read_state():
    stacks = []
    while True:
        line = input().split()
        if not line:
            return frozenset(stacks)
        stacks.append(tuple(line))`,
    stub: r`
def next_states(state):
    # state is a set of stacks, and each stack is a tuple with its top block last
    return []

def fewest(start, goal):
    return -1`,
    fn: r`
def next_states(state):
    # state is a set of stacks, and each stack is a tuple with its top block last
    out = []
    for source in state:
        block, rest = source[-1], source[:-1]
        others = state - {source}
        left = others | {rest} if rest else others
        if rest:
            out.append(left | {(block,)})
        for target in others:
            out.append((left - {target}) | {target + (block,)})
    return out

def fewest(start, goal):
    steps = {start: 0}
    queue = deque([start])
    while queue:
        state = queue.popleft()
        if state == goal:
            return steps[state]
        for new in next_states(state):
            if new not in steps:
                steps[new] = steps[state] + 1
                queue.append(new)
    return -1`,
    main: r`
start = read_state()
goal = read_state()
print(fewest(start, goal))`,
    tests: ["A C\nB\n\nC B A\n\n", "A B C\n\nC B A\n\n", "A\nB\n\nA B\n\n", "A B\nC D\n\nA B\nC D\n\n", "D C\nA B\n\nA C\nD B\n\n"],
    hints: ["For each stack, take off its top block. It can go on any other stack, or on the table if it wasn't already there alone.", "A frozenset of tuples can be a key of a dictionary, so BFS can remember it.", "Take out the old stack, add what is left of it, and swap the target for the target with the block on top."],
    exam: "The first test is the Sussman anomaly. In STRIPS, write each action with its preconditions, add list and delete list.",
  }),
  py({
    id: "ai-expert", unit: 5, title: "A small expert system", papers: 7,
    ask: "Each rule has a name: R1: fever cough -> flu. After a blank line come the facts that the user gives. Fire the rules in order until nothing changes. For each rule that fires print \"R1: flu because fever, cough\". If none fires, print \"No conclusion\".",
    top: r`
def read_rules():
    # "R1: a b -> c" becomes ("R1", ["a", "b"], "c")
    rules = []
    while True:
        line = input()
        if not line.strip():
            return rules
        name, rest = line.split(":")
        left, right = rest.split("->")
        rules.append((name, left.split(), right.strip()))`,
    stub: r`
def run(rules, facts):
    # return the lines of the explanation
    return []`,
    fn: r`
def run(rules, facts):
    # return the lines of the explanation
    known = set(facts)
    lines = []
    fired = True
    while fired:
        fired = False
        for name, needs, gives in rules:
            if gives not in known and all(n in known for n in needs):
                known.add(gives)
                lines.append(f"{name}: {gives} because {', '.join(needs)}")
                fired = True
    return lines`,
    main: r`
rules = read_rules()
lines = run(rules, input().split())
print("\n".join(lines) or "No conclusion")`,
    tests: ["R1: fever cough -> flu\nR2: flu tired -> rest\nR3: rash -> allergy\n\nfever cough tired\n", "R1: rest -> sleep\nR2: fever cough -> flu\nR3: flu -> rest\n\nfever cough\n", "R1: fever cough -> flu\n\nfever\n"],
    hints: ["The loop is forward chaining: repeat until no rule fires.", "When a rule fires, keep its name and its left side for the explanation. ', '.join(needs) writes them with commas."],
    exam: "The rules are the knowledge base, the facts are the working memory, run() is the inference engine, and the \"because\" lines are the explanation facility.",
  }),
  py({
    id: "ai-meansends", unit: 5, title: "Means-ends analysis",
    ask: "Change a start number into a goal number. Each operator adds a fixed amount, which may be negative. At each step use the one that leaves the smallest difference, and stop when none makes it smaller. Print each number reached, then \"Done\" or \"Stuck\". If two are equal, use the one given first.",
    stub: r`
def means_ends(now, goal, operators):
    # return the list of numbers reached, starting with now
    return [now]`,
    fn: r`
def means_ends(now, goal, operators):
    # return the list of numbers reached, starting with now
    path = [now]
    while now != goal:
        best = min(operators, key=lambda op: abs(goal - (now + op)))
        if abs(goal - (now + best)) >= abs(goal - now):
            break
        now += best
        path.append(now)
    return path`,
    main: r`
now, goal = map(int, input().split())
path = means_ends(now, goal, list(map(int, input().split())))
print(*path)
print("Done" if path[-1] == goal else "Stuck")`,
    tests: ["0 17\n10 5 1 -1\n", "20 3\n-5 -2 1\n", "0 6\n5 3\n", "4 4\n1\n"],
    hints: ["The difference is abs(goal - now).", "Try each operator, and keep the one that leaves the smallest difference. min() with a key does this, and keeps the first when two tie.", "If even the best one doesn't make it smaller, stop."],
    exam: "The third test gets stuck at 5, though 3 + 3 makes 6. Means-ends analysis looks only one step ahead, so it can miss the way.",
  }),
];
