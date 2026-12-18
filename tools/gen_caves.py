#!/usr/bin/env python3
"""Authoring tool: builds the 16 original Cosmic Boulder Dash caves (A-P).

The caves are ORIGINAL layouts made for this project. They are not copies of
the 1984 Boulder Dash maps. Output: src/data/caves.ts with plain ASCII maps
(38x20 interior; the engine adds the steel border).

Legend: ' ' empty, '.' dirt, 'O' boulder, '*' diamond, '#' brick wall,
'X' steel, 'E' exit, 'P' Rockford start, 'F' firefly, 'B' butterfly,
'A' amoeba, '%' magic wall.
"""
from pathlib import Path

W, H = 38, 20


class Cave:
    def __init__(self):
        self.g = [['.'] * W for _ in range(H)]

    def fill(self, x0, y0, x1, y1, ch):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.put(x, y, ch)
        return self

    def put(self, x, y, ch):
        assert 0 <= x < W and 0 <= y < H, (x, y)
        self.g[y][x] = ch
        return self

    def hline(self, x0, x1, y, ch):
        return self.fill(min(x0, x1), y, max(x0, x1), y, ch)

    def vline(self, x, y0, y1, ch):
        return self.fill(x, min(y0, y1), x, max(y0, y1), ch)

    def box(self, x0, y0, x1, y1, ch='X'):
        self.hline(x0, x1, y0, ch)
        self.hline(x0, x1, y1, ch)
        self.vline(x0, y0, y1, ch)
        self.vline(x1, y0, y1, ch)
        return self

    def boulder_row(self, x0, x1, y, step=3):
        for x in range(x0, x1 + 1, step):
            self.put(x, y, 'O')
        return self

    def exit_room(self, x0, y0, dx, dy, ex, ey):
        """Steel room with a doorway at (dx,dy) and the exit at (ex,ey)."""
        self.box(x0, y0, x0 + 4, y0 + 3)
        self.put(dx, dy, ' ')
        self.put(ex, ey, 'E')
        return self

    def rows(self):
        out = [''.join(r) for r in self.g]
        assert len(out) == H and all(len(r) == W for r in out)
        return out

    def mirror_h(self):
        # horizontal mirror (left-right)
        c = Cave()
        c.g = [row[::-1] for row in self.g]
        return c

    def mirror_v(self):
        c = Cave()
        c.g = self.g[::-1]
        return c

    def rot180(self):
        c = Cave()
        c.g = [row[::-1] for row in self.g[::-1]]
        return c

    def invert_terrain(self):
        c = Cave()
        for y in range(H):
            for x in range(W):
                ch = self.g[y][x]
                if ch == '.':
                    c.g[y][x] = ' '
                elif ch == ' ':
                    c.g[y][x] = '.'
                else:
                    c.g[y][x] = ch
        return c

    def swap_bd(self):
        c = Cave()
        for y in range(H):
            for x in range(W):
                ch = self.g[y][x]
                if ch == 'O':
                    c.g[y][x] = '*'
                elif ch == '*':
                    c.g[y][x] = 'O'
                else:
                    c.g[y][x] = ch
        return c

    def shift(self, dx, dy):
        c = Cave()
        for y in range(H):
            for x in range(W):
                sx = (x - dx) % W
                sy = (y - dy) % H
                c.g[y][x] = self.g[sy][sx]
        return c


def cave_a():
    # A - First Dig: open earth, calm intro, boulders resting on a steel shelf.
    c = Cave()
    c.fill(1, 15, 4, 17, ' ')
    c.put(2, 16, 'P')
    c.exit_room(31, 14, 31, 16, 33, 16)
    c.hline(8, 28, 6, 'X')
    c.boulder_row(10, 26, 5, 4)
    for (x, y) in [(13, 9), (16, 13), (20, 10), (24, 14), (27, 8), (8, 12), (9, 17), (15, 17),
                   (22, 17), (26, 3), (4, 8), (5, 3), (30, 4), (33, 8), (35, 11), (19, 3)]:
        c.put(x, y, '*')
    c.vline(30, 6, 10, '#')
    c.vline(6, 9, 13, '#')
    return c


def cave_b():
    # B - Stone Halls: brick rooms with dirt doorways and boulder shelves.
    c = Cave()
    for x in (9, 19, 29):
        c.vline(x, 0, 19, '#')
    for (x, y) in [(9, 2), (9, 3), (9, 16), (9, 17), (19, 9), (19, 10), (19, 4), (19, 5),
                   (29, 14), (29, 15), (29, 7), (29, 8)]:
        c.put(x, y, '.')
    c.hline(2, 7, 8, 'X'); c.boulder_row(2, 6, 7, 2)
    c.hline(12, 17, 12, 'X'); c.boulder_row(12, 16, 11, 2)
    c.hline(22, 27, 6, 'X'); c.boulder_row(22, 26, 5, 2)
    c.hline(31, 36, 11, 'X'); c.boulder_row(32, 36, 10, 2)
    for (x, y) in [(3, 3), (6, 14), (4, 17), (13, 4), (16, 8), (13, 16), (24, 15), (26, 2), (23, 17),
                   (33, 3), (35, 17), (15, 13), (5, 11)]:
        c.put(x, y, '*')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.put(2, 16, 'P')
    return c


def cave_c():
    # C - Labyrinth: a serpentine brick maze; almost every jewel matters.
    c = Cave()
    c.hline(3, 34, 4, '#')
    c.hline(4, 35, 8, '#')
    c.hline(3, 34, 12, '#')
    c.hline(4, 35, 16, '#')
    c.fill(1, 0, 4, 2, ' ')
    c.put(2, 1, 'P')
    pts = [(8, 2), (14, 2), (20, 1), (26, 2), (32, 2), (12, 6), (18, 6), (24, 6), (30, 6),
           (6, 10), (12, 10), (18, 9), (24, 10), (30, 10), (8, 14), (14, 14), (20, 13), (26, 14),
           (32, 14), (10, 18), (18, 18), (26, 18)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(14, 16, 7, 'X')
    c.boulder_row(14, 16, 6, 2)
    c.fill(0, 17, 3, 19, ' ')
    c.put(2, 18, 'E')
    return c


def cave_d():
    # D - Butterflies: open cavern with butterflies and a boulder shelf above.
    c = Cave()
    c.fill(0, 9, 4, 11, ' ')
    c.put(2, 10, 'P')
    c.exit_room(31, 1, 31, 3, 34, 3)
    c.hline(6, 28, 2, 'X')
    c.boulder_row(8, 26, 1, 3)
    for (x, y) in [(12, 8), (24, 7), (18, 14), (29, 15)]:
        c.put(x, y, 'B')
    for (x, y) in [(8, 5), (14, 5), (20, 4), (26, 5), (6, 16), (12, 18), (18, 9), (22, 17), (28, 11),
                   (33, 9), (35, 16), (15, 11), (24, 12), (32, 17), (4, 4), (21, 9)]:
        c.put(x, y, '*')
    c.vline(5, 5, 7, '#'); c.vline(5, 13, 15, '#')
    c.vline(30, 9, 11, '#')
    return c


def cave_e():
    # E - Guards: fireflies patrol the jewels in an open hall with pillars.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(30, 1, 30, 3, 33, 3)
    for (x, y) in [(15, 5), (22, 9), (28, 5), (13, 14), (25, 15), (31, 12)]:
        c.put(x, y, 'F')
    for (x, y) in [(6, 3), (10, 8), (18, 12), (4, 12), (20, 17), (29, 17), (34, 10), (34, 15),
                   (12, 3), (24, 3), (16, 18), (8, 17), (7, 15), (35, 5)]:
        c.put(x, y, '*')
    c.vline(10, 5, 10, 'X'); c.vline(20, 5, 10, 'X'); c.vline(28, 12, 16, 'X')
    c.hline(12, 18, 6, '#'); c.hline(22, 27, 12, '#')
    return c


def cave_f():
    # F - Firefly Dens: three steel dens with a firefly and two diamonds each.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    for bx in (2, 15, 28):
        c.box(bx, 1, bx + 8, 6)
        c.fill(bx + 1, 2, bx + 7, 5, '.')
        c.fill(bx + 3, 6, bx + 5, 6, ' ')  # doorway
        c.put(bx + 4, 4, 'F')
        c.put(bx + 2, 3, '*'); c.put(bx + 6, 3, '*')
    for (x, y) in [(5, 11), (12, 14), (19, 10), (24, 16), (31, 12), (35, 16), (10, 18), (28, 18),
                   (16, 9), (22, 12), (9, 8), (27, 10)]:
        c.put(x, y, '*')
    c.hline(6, 12, 9, '#')
    c.hline(22, 30, 8, '#')
    c.exit_room(32, 15, 32, 17, 34, 17)
    return c


def cave_g():
    # G - Amoeba: a living blob in a garden; jewels outside and around it.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.fill(13, 7, 24, 13, ' ')
    c.fill(15, 9, 22, 11, 'A')
    c.fill(3, 3, 8, 4, 'X')
    for (x, y) in [(5, 8), (8, 14), (10, 5), (12, 17), (18, 3), (24, 4), (27, 9), (29, 14), (27, 17),
                   (33, 9), (35, 14), (31, 17), (19, 16), (6, 18), (21, 18), (11, 12), (26, 12)]:
        c.put(x, y, '*')
    c.hline(13, 24, 6, '#'); c.hline(13, 24, 14, '#')
    c.fill(17, 6, 18, 6, '.'); c.fill(20, 14, 21, 14, '.')
    c.vline(9, 9, 12, 'X')
    return c


def cave_h():
    # H - Enchanted Wall: dig the dirt plug to drop boulders into the magic wall.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.hline(8, 29, 9, 'X')
    c.fill(14, 9, 17, 9, '%')
    c.fill(12, 8, 19, 8, '.')
    c.fill(14, 7, 17, 7, 'O')
    c.put(10, 8, 'O'); c.put(22, 8, 'O'); c.put(26, 8, 'O')
    c.fill(30, 9, 37, 9, 'X')
    c.fill(30, 9, 31, 9, ' ')
    for (x, y) in [(6, 4), (9, 2), (14, 3), (19, 2), (24, 4), (28, 3), (33, 5), (35, 10), (33, 15),
                   (27, 13), (22, 16), (12, 14), (6, 13), (17, 17), (10, 18), (3, 6), (35, 3)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c


def cave_i():
    # I - Greed: a field of plenty; collect a lot of jewels.
    c = Cave()
    c.fill(0, 9, 3, 11, ' ')
    c.put(2, 10, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.fill(8, 3, 12, 6, 'X'); c.fill(24, 3, 28, 6, 'X')
    c.boulder_row(8, 12, 2, 2); c.boulder_row(24, 28, 2, 2)
    c.fill(16, 9, 21, 12, 'X')
    c.boulder_row(16, 21, 8, 2)
    pts = [(5, 3), (6, 6), (4, 15), (9, 9), (12, 12), (14, 16), (17, 4), (20, 6), (22, 11), (25, 14),
           (28, 16), (30, 7), (33, 9), (35, 13), (34, 17), (29, 11), (22, 17), (16, 18), (11, 18),
           (7, 17), (32, 15), (15, 8), (27, 9), (21, 15), (13, 5)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(14, 18, 16, '#'); c.hline(18, 22, 4, '#')
    return c


def cave_j():
    # J - Tracks: horizontal lanes with patrolling fireflies; dirt gaps between lanes.
    c = Cave()
    for y in (5, 10, 15):
        c.hline(0, 37, y, '#')
    c.fill(33, 5, 34, 5, '.')
    c.fill(3, 10, 4, 10, '.')
    c.fill(33, 15, 34, 15, '.')
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 2, 'P')
    for (x, y) in [(22, 3), (16, 7), (24, 8), (12, 13), (26, 13)]:
        c.put(x, y, 'F')
    c.box(0, 17, 4, 19); c.put(2, 17, ' '); c.put(2, 18, 'E')
    pts = [(8, 2), (14, 2), (27, 2), (31, 3), (6, 7), (10, 8), (21, 8), (29, 8), (8, 12), (18, 12),
           (22, 13), (30, 12), (8, 17), (14, 17), (19, 17), (24, 17), (30, 17), (12, 4), (28, 14)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(6, 9, 2, 'X'); c.boulder_row(7, 9, 1, 2)
    c.hline(18, 26, 17, 'X'); c.boulder_row(20, 24, 16, 2)
    return c


def cave_k():
    # K - Crowd: dense boulder shelves with dirt pockets of jewels between them.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.hline(6, 13, 4, 'X'); c.fill(7, 3, 12, 3, 'O')
    c.hline(18, 26, 4, 'X'); c.fill(19, 3, 25, 3, 'O')
    c.hline(10, 18, 9, 'X'); c.fill(11, 8, 17, 8, 'O')
    c.hline(23, 30, 9, 'X'); c.fill(24, 8, 29, 8, 'O')
    c.hline(4, 12, 14, 'X'); c.fill(5, 13, 11, 13, 'O')
    c.hline(17, 25, 14, 'X'); c.fill(18, 13, 24, 13, 'O')
    c.hline(29, 36, 14, 'X'); c.fill(30, 13, 35, 13, 'O')
    for (x, y) in [(3, 6), (9, 6), (15, 6), (21, 6), (27, 6), (33, 6), (7, 11), (14, 11), (21, 11),
                   (28, 11), (34, 11), (8, 16), (15, 16), (22, 16), (29, 16), (35, 17), (20, 17),
                   (12, 17), (2, 12), (6, 8)]:
        c.put(x, y, '*')
    return c


def cave_l():
    # L - Walls: three brick vaults holding jewels; open the dirt doorways.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')

    def vault(x0, y0, x1, y1):
        c.box(x0, y0, x1, y1, '#')
        c.put((x0 + x1) // 2, y1, '.')

    vault(6, 2, 14, 8); vault(22, 2, 30, 8); vault(12, 11, 24, 17)
    for (x, y) in [(8, 4), (11, 4), (13, 6), (25, 4), (28, 5), (24, 6), (15, 13), (18, 15), (21, 13), (16, 16)]:
        c.put(x, y, '*')
    c.put(26, 6, 'F'); c.put(29, 3, 'F')
    for (x, y) in [(2, 4), (3, 9), (34, 11), (35, 16), (27, 13), (29, 16), (5, 15), (22, 18), (34, 6), (18, 5)]:
        c.put(x, y, '*')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.hline(6, 10, 11, 'X'); c.boulder_row(7, 9, 10, 2)
    return c


def cave_m():
    # M - Apocalypse: amoeba on the left, butterflies on the right, jewels between.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')
    c.box(1, 1, 4, 4); c.put(1, 2, ' '); c.put(2, 2, 'E')
    c.fill(5, 8, 12, 12, ' '); c.fill(6, 9, 11, 11, 'A')
    c.hline(5, 12, 7, '#'); c.hline(5, 12, 13, '#')
    c.fill(7, 7, 8, 7, '.'); c.fill(9, 13, 10, 13, '.')
    c.hline(2, 30, 6, 'X')
    c.fill(19, 6, 22, 6, ' ')
    c.boulder_row(4, 30, 5, 3)
    for (x, y) in [(24, 4), (28, 9), (25, 14), (31, 6), (33, 12), (29, 17), (22, 10), (34, 16)]:
        c.put(x, y, 'B')
    for (x, y) in [(15, 4), (15, 10), (15, 15), (22, 12), (26, 8), (30, 11), (31, 15), (34, 8), (22, 17),
                   (28, 3), (34, 3), (8, 3), (16, 17), (26, 17), (8, 16), (5, 16), (12, 4), (4, 17), (33, 18)]:
        c.put(x, y, '*')
    return c


def cave_n():
    # N - Zigzag: zigzag steel corridors with fireflies and butterflies.
    c = Cave()
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 1, 'P')
    c.exit_room(32, 16, 32, 18, 34, 18)
    for i, y in enumerate((3, 7, 11, 15)):
        if i % 2 == 0:
            c.hline(0, 30, y, 'X')
            c.fill(31, y, 33, y + 1, '.')
        else:
            c.hline(7, 37, y, 'X')
            c.fill(4, y, 6, y + 1, '.')
    c.vline(24, 4, 5, 'X'); c.vline(14, 8, 9, 'X'); c.vline(24, 12, 13, 'X')
    for (x, y) in [(12, 2), (20, 2), (28, 5), (18, 9), (8, 9), (28, 13), (30, 13), (12, 13), (18, 17), (26, 17),
                   (5, 17), (33, 10), (2, 11), (35, 5)]:
        c.put(x, y, '*')
    for (x, y) in [(14, 5), (30, 9), (9, 13), (22, 17), (34, 5)]:
        c.put(x, y, 'F')
    c.put(10, 17, 'B')
    c.boulder_row(17, 21, 17, 2)
    return c


def cave_o():
    # O - Funnel: boulders inside a steel funnel roll into the enchanted wall.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    for i in range(9):
        c.put(8 + i, 4 + i, 'X')
        c.put(29 - i, 4 + i, 'X')
    c.fill(17, 13, 20, 13, '%')
    c.hline(8, 29, 14, 'X')
    c.fill(17, 14, 20, 14, '.')
    c.fill(15, 5, 22, 6, 'O')
    c.fill(16, 7, 21, 7, '.')
    c.fill(17, 8, 20, 8, 'O')
    c.fill(17, 9, 20, 10, '.')
    for (x, y) in [(10, 16), (14, 17), (18, 16), (22, 17), (26, 16), (30, 17), (12, 11), (25, 11),
                   (6, 8), (30, 8), (4, 13), (33, 12), (8, 4), (28, 4), (17, 18), (21, 18), (14, 9), (24, 9)]:
        c.put(x, y, '*')
    c.vline(35, 7, 14, '#')
    return c


def cave_p():
    # P - Enchanted Boxes: four steel vaults whose roofs are magic walls.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')

    def box_vault(x0, y0):
        x1, y1 = x0 + 7, y0 + 5
        c.box(x0, y0, x1, y1, 'X')
        c.fill(x0 + 2, y0, x1 - 2, y0, '%')
        c.put(x0 + 3, y1, ' ')
        c.put(x0 + 4, y1, ' ')
        c.fill(x0 + 1, y0 - 2, x1 - 1, y0 - 1, '.')
        c.fill(x0 + 2, y0 - 2, x1 - 2, y0 - 2, 'O')
        c.put(x0 + 1, y0 + 3, '*'); c.put(x1 - 1, y0 + 3, '*')
        c.put(x0 + 3, y0 + 4, '*'); c.put(x0 + 4, y0 + 4, '*')

    for (x0, y0) in [(3, 5), (25, 5), (3, 12), (25, 12)]:
        box_vault(x0, y0)
    c.hline(13, 22, 5, 'X'); c.boulder_row(14, 21, 4, 2)
    c.hline(13, 22, 12, 'X'); c.boulder_row(14, 21, 11, 2)
    for (x, y) in [(1, 2), (12, 1), (24, 2), (36, 2), (12, 9), (36, 9), (1, 16), (12, 16), (24, 16),
                   (36, 17), (18, 9), (17, 2), (19, 14), (22, 14)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c


# ---------------------------------------------------------------------------
# Distinct variants for caves A-D (difficulties 2..5). Each keeps the cave theme
# but changes geometry, routes and situations. Difficulty 1 keeps the original.
# ---------------------------------------------------------------------------

def cave_a2():
    # A2 - Shelf moved to the bottom band; exit on the left; two vertical brick walls.
    c = Cave()
    c.fill(33, 15, 36, 17, ' ')
    c.put(35, 16, 'P')
    c.exit_room(1, 1, 1, 3, 3, 3)
    c.hline(8, 28, 14, 'X'); c.boulder_row(10, 26, 13, 4)
    for (x, y) in [(5, 5), (9, 9), (13, 6), (17, 10), (21, 5), (25, 9), (29, 6), (33, 10),
                   (4, 17), (12, 17), (20, 17), (28, 17), (6, 3), (14, 3), (22, 3), (30, 3)]:
        c.put(x, y, '*')
    c.vline(12, 3, 7, '#'); c.vline(24, 8, 12, '#')
    return c

def cave_a3():
    # A3 - Shelf on the right side vertical; exit bottom-right; open left field.
    c = Cave()
    c.fill(1, 1, 4, 3, ' ')
    c.put(2, 2, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.vline(30, 3, 17, 'X'); c.boulder_row(29, 29, 5, 1)
    for i in range(6):
        c.put(30, 4 + i*2, 'O')
    for (x, y) in [(6, 4), (10, 7), (14, 3), (18, 8), (22, 5), (26, 9), (8, 13), (12, 16),
                   (16, 12), (20, 15), (24, 11), (5, 18), (9, 18), (13, 18), (17, 18), (21, 18)]:
        c.put(x, y, '*')
    c.hline(6, 26, 10, '#')
    return c

def cave_a4():
    # A4 - Two shelves: top and bottom; exit centre-right; maze of short walls.
    c = Cave()
    c.fill(1, 16, 4, 18, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 8, 32, 10, 34, 10)
    c.hline(6, 16, 4, 'X'); c.boulder_row(7, 15, 3, 3)
    c.hline(22, 32, 16, 'X'); c.boulder_row(23, 31, 15, 3)
    for (x, y) in [(5, 8), (9, 12), (13, 9), (17, 6), (21, 11), (25, 7), (29, 12), (7, 18),
                   (11, 14), (15, 18), (19, 14), (23, 18), (27, 14), (31, 18), (4, 5), (18, 3)]:
        c.put(x, y, '*')
    c.vline(18, 6, 9, '#'); c.vline(10, 11, 15, '#')
    return c

def cave_a5():
    # A5 - Open field with scattered boulders and a long brick corridor to exit.
    c = Cave()
    c.fill(1, 15, 4, 17, ' ')
    c.put(2, 16, 'P')
    c.exit_room(33, 1, 33, 3, 35, 3)
    for (x, y) in [(9, 2), (13, 5), (17, 3), (21, 6), (25, 2), (29, 5), (33, 4),
                   (6, 9), (10, 12), (14, 9), (18, 13), (22, 10), (26, 14), (30, 9),
                   (5, 17), (9, 16), (13, 18), (17, 17), (21, 16), (25, 18)]:
        c.put(x, y, '*')
    # scattered boulders
    for (x, y) in [(8, 4), (16, 7), (24, 11), (12, 14), (20, 3), (28, 8)]:
        c.put(x, y, 'O')
    c.hline(5, 33, 8, '#')
    c.fill(15, 8, 17, 8, '.')
    return c

def cave_b2():
    # B2 - Horizontal brick bands instead of vertical halls; rooms stacked.
    c = Cave()
    c.hline(0, 37, 6, '#'); c.hline(0, 37, 13, '#')
    for x in (4, 12, 20, 28, 36):
        c.put(x, 6, '.'); c.put(x, 13, '.')
    c.fill(1, 17, 4, 19, ' '); c.put(2, 18, 'P')
    c.exit_room(32, 2, 32, 4, 34, 4)
    c.hline(6, 12, 3, 'X'); c.boulder_row(7, 11, 2, 2)
    c.hline(20, 26, 10, 'X'); c.boulder_row(21, 25, 9, 2)
    c.hline(30, 36, 17, 'X'); c.boulder_row(31, 35, 16, 2)
    for (x, y) in [(3, 2), (8, 4), (15, 2), (22, 4), (30, 1), (34, 17), (6, 9), (12, 11),
                   (18, 9), (24, 11), (30, 9), (3, 16), (10, 15), (18, 16), (26, 15)]:
        c.put(x, y, '*')
    return c

def cave_b3():
    # B3 - Diagonal brick staircase dividing the cave; boulder shelves on landings.
    c = Cave()
    for i in range(18):
        c.put(2 + i, 2 + i, '#')
    # doorways through the diagonal
    for (x, y) in [(4, 4), (8, 8), (12, 12), (16, 16)]:
        c.put(x, y, '.')
    c.fill(1, 17, 4, 19, ' '); c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 3, 34, 3)
    c.hline(24, 30, 6, 'X'); c.boulder_row(25, 29, 5, 2)
    c.hline(28, 34, 12, 'X'); c.boulder_row(29, 33, 11, 2)
    for (x, y) in [(6, 2), (10, 6), (14, 10), (18, 14), (26, 3), (30, 8), (34, 4), (5, 16),
                   (9, 17), (13, 17), (20, 17), (24, 14), (28, 17), (32, 16), (36, 17)]:
        c.put(x, y, '*')
    return c

def cave_b4():
    # B4 - Three vertical halls but doorways at different heights; extra boulder shelf mid-cave.
    c = Cave()
    for x in (9, 19, 29):
        c.vline(x, 0, 19, '#')
    for (x, y) in [(9, 5), (9, 6), (9, 12), (9, 13), (19, 2), (19, 3), (19, 17), (19, 18),
                   (29, 8), (29, 9), (29, 14), (29, 15)]:
        c.put(x, y, '.')
    c.fill(1, 17, 4, 19, ' '); c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.hline(2, 7, 4, 'X'); c.boulder_row(3, 6, 3, 2)
    c.hline(12, 17, 9, 'X'); c.boulder_row(13, 16, 8, 2)
    c.hline(22, 27, 14, 'X'); c.boulder_row(23, 26, 13, 2)
    c.hline(31, 36, 6, 'X'); c.boulder_row(32, 35, 5, 2)
    for (x, y) in [(3, 2), (6, 14), (4, 17), (13, 4), (16, 8), (13, 16), (24, 2), (26, 15),
                   (23, 17), (33, 3), (35, 17), (15, 13), (5, 11), (10, 10), (20, 10), (30, 10)]:
        c.put(x, y, '*')
    return c

def cave_b5():
    # B5 - Open cavern with brick pillars and several small boulder shelves.
    c = Cave()
    c.fill(1, 17, 4, 19, ' '); c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    for (x, y) in [(8, 4), (8, 12), (16, 6), (16, 14), (24, 3), (24, 11), (32, 8)]:
        c.vline(x, y, y+2, '#')
    c.hline(4, 10, 7, 'X'); c.boulder_row(5, 9, 6, 2)
    c.hline(18, 24, 11, 'X'); c.boulder_row(19, 23, 10, 2)
    c.hline(28, 34, 15, 'X'); c.boulder_row(29, 33, 14, 2)
    for (x, y) in [(3, 3), (6, 14), (4, 17), (13, 4), (16, 8), (13, 16), (24, 15), (26, 2), (23, 17),
                   (33, 3), (35, 17), (15, 13), (5, 11), (10, 9), (21, 6), (29, 12), (35, 9)]:
        c.put(x, y, '*')
    return c

def cave_c2():
    # C2 - Horizontal maze bands; serpentine route with boulder shelf at bottom.
    c = Cave()
    c.hline(3, 34, 5, '#'); c.hline(4, 35, 9, '#'); c.hline(3, 34, 13, '#'); c.hline(4, 35, 17, '#')
    # doorways
    for (x, y) in [(6, 5), (30, 5), (8, 9), (32, 9), (5, 13), (29, 13)]:
        c.put(x, y, '.')
    c.fill(1, 0, 4, 2, ' '); c.put(2, 1, 'P')
    pts = [(8, 2), (14, 2), (20, 1), (26, 2), (32, 2), (10, 7), (16, 7), (22, 6), (28, 7),
           (6, 11), (12, 10), (18, 11), (24, 10), (30, 11), (8, 15), (14, 15), (20, 14), (26, 15), (32, 15)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(18, 20, 12, 'X'); c.boulder_row(18, 20, 11, 2)
    c.fill(0, 18, 3, 19, ' '); c.put(2, 18, 'E')
    return c

def cave_c3():
    # C3 - Vertical maze columns; exit on the right; diamonds in side pockets.
    c = Cave()
    c.vline(8, 2, 18, '#'); c.vline(16, 0, 16, '#'); c.vline(24, 4, 19, '#'); c.vline(32, 1, 17, '#')
    for (x, y) in [(8, 6), (8, 12), (16, 4), (16, 10), (24, 8), (24, 14), (32, 5), (32, 11)]:
        c.put(x, y, '.')
    c.fill(1, 0, 4, 2, ' '); c.put(2, 1, 'P')
    pts = [(3, 4), (5, 14), (10, 2), (12, 16), (14, 8), (20, 3), (22, 13), (20, 9), (28, 6),
           (30, 15), (34, 2), (36, 12), (3, 9), (35, 7), (11, 12), (27, 10)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(10, 12, 7, 'X'); c.boulder_row(10, 12, 6, 2)
    c.fill(35, 18, 37, 19, ' '); c.put(36, 18, 'E')
    return c

def cave_c4():
    # C4 - Spiral-ish maze: concentric brick rectangles with doorways.
    c = Cave()
    c.box(4, 2, 33, 17, '#')
    c.box(8, 5, 29, 14, '#')
    c.box(12, 8, 25, 11, '#')
    # doorways
    for (x, y) in [(4, 9), (33, 9), (8, 8), (29, 11), (12, 9), (25, 9), (18, 2), (18, 17)]:
        c.put(x, y, '.')
    c.fill(1, 0, 4, 2, ' '); c.put(2, 1, 'P')
    pts = [(6, 3), (20, 3), (31, 3), (6, 16), (20, 16), (31, 16), (10, 6), (15, 6), (22, 6),
           (10, 13), (15, 13), (22, 13), (14, 9), (20, 9), (27, 9), (2, 9), (36, 6), (36, 13), (18, 3)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(16, 18, 5, 'X'); c.boulder_row(16, 18, 4, 2)
    c.fill(0, 17, 3, 19, ' '); c.put(2, 18, 'E')
    return c

def cave_c5():
    # C5 - Open labyrinth with scattered brick islands and a boulder shelf.
    c = Cave()
    for (rx, ry) in [(5, 3), (14, 2), (23, 4), (31, 2), (4, 10), (13, 9), (22, 10), (31, 10)]:
        c.box(rx, ry, rx+3, ry+2, '#')
    c.fill(1, 0, 4, 2, ' '); c.put(2, 1, 'P')
    pts = [(2, 4), (6, 8), (10, 3), (12, 7), (16, 14), (20, 9), (24, 3), (28, 8),
           (30, 14), (34, 9), (7, 16), (19, 17), (25, 16), (33, 16), (11, 18), (27, 18),
           (4, 6), (18, 12), (32, 4), (14, 17)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(10, 14, 17, 'X'); c.boulder_row(11, 13, 16, 2)
    c.fill(0, 17, 3, 19, ' '); c.put(2, 18, 'E')
    return c

def cave_d2():
    # D2 - Butterflies in side pockets; boulder shelf on the left.
    c = Cave()
    c.fill(0, 9, 4, 11, ' '); c.put(2, 10, 'P')
    c.exit_room(1, 1, 1, 3, 3, 3)
    c.hline(24, 36, 2, 'X'); c.boulder_row(26, 34, 1, 3)
    for (x, y) in [(6, 5), (10, 8), (14, 4), (18, 7), (22, 5), (26, 9), (30, 6), (34, 8),
                   (5, 16), (9, 13), (13, 17), (17, 14), (21, 16), (25, 18), (29, 15), (33, 17)]:
        c.put(x, y, '*')
    for (x, y) in [(12, 6), (24, 12), (34, 10), (8, 14)]:
        c.put(x, y, 'B')
    c.vline(18, 3, 5, '#'); c.vline(18, 12, 14, '#')
    c.vline(6, 9, 11, '#')
    return c

def cave_d3():
    # D3 - Vertical boulder shelf on the right; butterflies on the left; open centre.
    c = Cave()
    c.fill(0, 9, 4, 11, ' '); c.put(2, 10, 'P')
    c.exit_room(32, 1, 32, 3, 34, 3)
    c.vline(32, 1, 19, 'X')
    c.put(32, 3, ' ')  # doorway through the steel column
    for i in range(7):
        c.put(31, 2 + i*2, 'O')
    for (x, y) in [(6, 4), (10, 7), (14, 3), (18, 8), (22, 5), (26, 9), (8, 14), (12, 17),
                   (16, 12), (20, 15), (24, 11), (28, 14), (7, 6), (15, 10), (23, 8), (27, 17)]:
        c.put(x, y, '*')
    for (x, y) in [(5, 8), (9, 12), (13, 5), (17, 16)]:
        c.put(x, y, 'B')
    c.hline(8, 26, 10, '#')
    c.put(17, 10, '.')
    return c

def cave_d4():
    # D4 - Two boulder shelves (top and bottom) with butterflies in between.
    c = Cave()
    c.fill(0, 9, 4, 11, ' '); c.put(2, 10, 'P')
    c.exit_room(31, 1, 31, 3, 34, 3)
    c.hline(6, 28, 2, 'X'); c.boulder_row(8, 26, 1, 3)
    c.hline(6, 28, 17, 'X'); c.boulder_row(8, 26, 16, 3)
    for (x, y) in [(8, 5), (14, 8), (20, 4), (26, 7), (6, 12), (12, 9), (18, 13), (24, 10),
                   (10, 15), (16, 11), (22, 14), (28, 9), (5, 6), (30, 16)]:
        c.put(x, y, '*')
    for (x, y) in [(12, 6), (24, 12), (18, 9), (9, 13)]:
        c.put(x, y, 'B')
    c.vline(5, 5, 7, '#'); c.vline(5, 13, 15, '#')
    c.vline(30, 9, 11, '#')
    return c

def cave_d5():
    # D5 - Open cavern with butterfly clusters in corners and a single shelf.
    c = Cave()
    c.fill(0, 9, 4, 11, ' '); c.put(2, 10, 'P')
    c.exit_room(31, 15, 31, 17, 34, 17)
    c.hline(10, 30, 5, 'X'); c.boulder_row(12, 28, 4, 3)
    for (x, y) in [(6, 3), (9, 7), (13, 4), (17, 8), (21, 3), (25, 7), (29, 4),
                   (5, 12), (8, 16), (12, 11), (16, 15), (20, 12), (24, 16), (28, 11),
                   (32, 8), (34, 13), (35, 17)]:
        c.put(x, y, '*')
    for (x, y) in [(7, 9), (31, 8), (9, 18), (27, 13)]:
        c.put(x, y, 'B')
    c.vline(6, 6, 8, '#'); c.vline(20, 9, 11, '#'); c.vline(33, 4, 6, '#')
    return c



def cave_e2():
    # E2 - Fireflies in a horizontal band; steel pillars vertical; exit on the left.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(1, 1, 1, 3, 3, 3)
    for (x, y) in [(6, 4), (12, 8), (18, 5), (24, 9), (30, 6), (14, 15)]:
        c.put(x, y, 'F')
    for (x, y) in [(5, 2), (9, 7), (13, 3), (17, 12), (21, 17), (25, 2), (29, 16), (33, 10),
                   (7, 18), (11, 14), (19, 18), (23, 4), (27, 13), (31, 17), (35, 5), (3, 9)]:
        c.put(x, y, '*')
    c.vline(10, 4, 10, 'X'); c.vline(20, 5, 11, 'X'); c.vline(28, 12, 16, 'X')
    c.hline(12, 18, 6, '#'); c.hline(22, 27, 12, '#')
    return c

def cave_e3():
    # E3 - Open hall with fireflies in corners and scattered steel pillars.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 1, 32, 3, 34, 3)
    for (x, y) in [(8, 3), (28, 4), (12, 12), (26, 14), (18, 8), (34, 11)]:
        c.put(x, y, 'F')
    for (x, y) in [(4, 2), (7, 6), (11, 9), (15, 3), (19, 14), (23, 6), (27, 10), (31, 2),
                   (35, 15), (5, 17), (9, 13), (13, 18), (17, 16), (21, 12), (25, 17), (29, 18)]:
        c.put(x, y, '*')
    c.vline(14, 2, 8, 'X'); c.vline(24, 9, 15, 'X')
    c.hline(6, 12, 11, '#'); c.hline(20, 26, 4, '#')
    return c

def cave_e4():
    # E4 - Two halls separated by a brick wall with a dirt doorway; fireflies on both sides.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.hline(0, 37, 10, '#')
    c.put(19, 10, '.')
    for (x, y) in [(7, 4), (14, 7), (26, 3), (33, 8), (9, 14), (24, 16)]:
        c.put(x, y, 'F')
    for (x, y) in [(4, 2), (10, 5), (16, 3), (22, 7), (28, 2), (34, 6), (5, 12), (11, 15),
                   (17, 13), (23, 17), (29, 12), (35, 16), (8, 18), (20, 18), (31, 18)]:
        c.put(x, y, '*')
    c.vline(12, 2, 9, 'X'); c.vline(26, 11, 19, 'X')
    c.put(26, 15, '.')
    return c

def cave_e5():
    # E5 - Dense field of pillars and fireflies; many jewels scattered.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 1, 32, 3, 34, 3)
    for (x, y) in [(5, 5), (11, 9), (17, 4), (23, 8), (29, 6), (35, 12), (8, 15), (20, 13)]:
        c.put(x, y, 'F')
    for (x, y) in [(4, 2), (8, 7), (12, 3), (16, 10), (20, 2), (24, 6), (28, 11), (32, 4),
                   (36, 9), (3, 17), (7, 13), (11, 18), (15, 16), (19, 14), (23, 17), (27, 18), (31, 15)]:
        c.put(x, y, '*')
    for x in (9, 15, 21, 27):
        c.vline(x, 3, 7, 'X')
    c.vline(33, 5, 7, 'X')
    c.hline(4, 34, 12, '#')
    c.fill(16, 12, 18, 12, '.')
    c.fill(24, 12, 26, 12, '.')
    c.fill(30, 12, 32, 12, '.')
    return c

def cave_f2():
    # F2 - Two large dens + one small den; dens in a row; extra jewels around.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    # den 1
    c.box(1, 1, 9, 6); c.fill(2, 2, 8, 5, '.'); c.fill(4, 6, 6, 6, ' '); c.put(5, 4, 'F'); c.put(3, 3, '*'); c.put(7, 3, '*')
    # den 2
    c.box(13, 1, 21, 6); c.fill(14, 2, 20, 5, '.'); c.fill(16, 6, 18, 6, ' '); c.put(17, 4, 'F'); c.put(15, 3, '*'); c.put(19, 3, '*')
    # den 3 small
    c.box(25, 2, 33, 6); c.fill(26, 3, 32, 5, '.'); c.fill(28, 6, 30, 6, ' '); c.put(29, 4, 'F'); c.put(27, 4, '*'); c.put(31, 4, '*')
    for (x, y) in [(5, 10), (12, 13), (19, 9), (26, 12), (33, 10), (9, 16), (16, 17), (23, 15), (30, 17), (36, 14)]:
        c.put(x, y, '*')
    c.hline(6, 12, 9, '#'); c.hline(22, 30, 8, '#')
    c.exit_room(32, 15, 32, 17, 34, 17)
    return c

def cave_f3():
    # F3 - Dens stacked vertically (two rows); open ground between.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    for (bx, by) in [(2, 1), (16, 1), (30, 1), (9, 10), (23, 10)]:
        c.box(bx, by, bx+7, by+4)
        c.fill(bx+1, by+1, bx+6, by+3, '.')
        c.fill(bx+3, by+4, bx+4, by+4, ' ')
        c.put(bx+3, by+2, 'F')
        c.put(bx+1, by+1, '*'); c.put(bx+5, by+1, '*')
    for (x, y) in [(6, 6), (13, 7), (20, 6), (27, 7), (34, 6), (5, 16), (12, 15), (19, 16), (26, 15), (33, 16)]:
        c.put(x, y, '*')
    c.exit_room(32, 15, 32, 17, 34, 17)
    return c

def cave_f4():
    # F4 - Single big den in the centre; many jewels scattered around.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.box(14, 4, 24, 9)
    c.fill(15, 5, 23, 8, '.')
    c.fill(18, 9, 20, 9, ' ')
    c.put(19, 7, 'F')
    for (x, y) in [(16, 6), (22, 6), (17, 8), (21, 8)]:
        c.put(x, y, '*')
    for (x, y) in [(3, 3), (8, 6), (12, 2), (27, 3), (32, 6), (36, 2), (4, 12), (9, 15),
                   (13, 10), (26, 12), (31, 15), (35, 10), (6, 18), (18, 16), (30, 18)]:
        c.put(x, y, '*')
    c.hline(4, 12, 4, '#'); c.hline(26, 34, 4, '#')
    c.exit_room(32, 15, 32, 17, 34, 17)
    return c

def cave_f5():
    # F5 - Four small dens in a 2x2 grid; scattered jewels in corridors.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    for (bx, by) in [(2, 1), (18, 1), (2, 10), (18, 10)]:
        c.box(bx, by, bx+6, by+4)
        c.fill(bx+1, by+1, bx+5, by+3, '.')
        c.fill(bx+2, by+4, bx+4, by+4, ' ')
        c.put(bx+3, by+2, 'F')
        c.put(bx+1, by+1, '*'); c.put(bx+4, by+2, '*')
    for (x, y) in [(10, 3), (10, 7), (10, 12), (10, 16), (26, 3), (26, 7), (26, 12), (26, 16),
                   (14, 5), (14, 14), (32, 5), (32, 14)]:
        c.put(x, y, '*')
    c.exit_room(32, 15, 32, 17, 34, 17)
    return c

def cave_g2():
    # G2 - Amoeba in the top-right; garden walls; jewels mostly on the left.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.fill(24, 3, 33, 9, ' ')
    c.fill(26, 5, 31, 7, 'A')
    c.fill(3, 3, 8, 4, 'X')
    for (x, y) in [(5, 8), (8, 14), (10, 5), (12, 17), (15, 3), (18, 4), (21, 9), (24, 14),
                   (27, 17), (31, 9), (33, 14), (35, 17), (19, 16), (6, 18), (13, 12), (9, 10)]:
        c.put(x, y, '*')
    c.hline(24, 33, 2, '#'); c.hline(24, 33, 10, '#')
    c.fill(27, 2, 28, 2, '.'); c.fill(29, 10, 30, 10, '.')
    c.vline(23, 3, 9, 'X')
    return c

def cave_g3():
    # G3 - Amoeba in the centre; garden split by steel pillar; jewels around.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.fill(13, 7, 24, 13, ' ')
    c.fill(15, 9, 22, 11, 'A')
    c.fill(3, 3, 8, 4, 'X')
    for (x, y) in [(5, 8), (8, 14), (10, 5), (12, 17), (18, 3), (24, 4), (27, 9), (29, 14),
                   (27, 17), (33, 9), (35, 14), (31, 17), (19, 16), (6, 18), (21, 18), (11, 12), (26, 12)]:
        c.put(x, y, '*')
    c.hline(13, 24, 6, '#'); c.hline(13, 24, 14, '#')
    c.fill(17, 6, 18, 6, '.'); c.fill(20, 14, 21, 14, '.')
    c.vline(9, 9, 12, 'X'); c.vline(25, 7, 13, 'X')
    return c

def cave_g4():
    # G4 - Amoeba on the left; garden on the left; jewels on the right and below.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.fill(5, 7, 12, 12, ' ')
    c.fill(6, 8, 11, 11, 'A')
    c.fill(3, 3, 8, 4, 'X')
    for (x, y) in [(14, 4), (17, 8), (20, 3), (23, 9), (26, 5), (29, 12), (32, 8), (35, 14),
                   (14, 16), (18, 17), (22, 15), (26, 18), (30, 16), (34, 18), (10, 17), (6, 15)]:
        c.put(x, y, '*')
    c.hline(5, 12, 6, '#'); c.hline(5, 12, 13, '#')
    c.fill(7, 6, 8, 6, '.'); c.fill(9, 13, 10, 13, '.')
    c.vline(13, 7, 12, 'X'); c.vline(18, 2, 5, 'X')
    return c

def cave_g5():
    # G5 - Two small amoeba blobs in separate gardens; jewels between and around.
    c = Cave()
    c.fill(0, 16, 4, 19, ' ')
    c.put(2, 17, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    # garden 1
    c.fill(4, 4, 9, 8, ' '); c.fill(5, 5, 8, 7, 'A')
    # garden 2
    c.fill(20, 10, 26, 14, ' '); c.fill(21, 11, 25, 13, 'A')
    for (x, y) in [(2, 2), (11, 3), (13, 7), (16, 2), (18, 6), (28, 4), (30, 8), (33, 3),
                   (4, 12), (7, 16), (12, 14), (15, 18), (19, 17), (27, 16), (31, 18), (35, 14)]:
        c.put(x, y, '*')
    c.hline(4, 9, 3, '#'); c.hline(4, 9, 9, '#')
    c.hline(20, 26, 9, '#'); c.hline(20, 26, 15, '#')
    c.fill(6, 3, 7, 3, '.'); c.fill(22, 9, 23, 9, '.')
    c.vline(11, 4, 8, 'X'); c.vline(18, 10, 14, 'X')
    return c

def cave_h2():
    # H2 - Magic wall on the left; boulders above; exit on the right; jewels scattered.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.hline(8, 29, 9, 'X')
    c.fill(8, 9, 11, 9, '%')
    c.fill(8, 8, 11, 8, '.')
    c.fill(8, 7, 11, 7, 'O')
    c.put(14, 8, 'O'); c.put(18, 8, 'O'); c.put(22, 8, 'O')
    c.fill(30, 9, 37, 9, 'X')
    c.fill(30, 9, 31, 9, ' ')
    for (x, y) in [(6, 4), (9, 2), (14, 3), (19, 2), (24, 4), (28, 3), (33, 5), (35, 10),
                   (33, 15), (27, 13), (22, 16), (12, 14), (6, 13), (17, 17), (10, 18), (3, 6), (35, 3)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c

def cave_h3():
    # H3 - Magic wall in the centre; boulders on both sides; exit on the left.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.hline(8, 29, 9, 'X')
    c.fill(17, 9, 20, 9, '%')
    c.fill(15, 8, 22, 8, '.')
    c.fill(15, 7, 22, 7, 'O')
    c.put(10, 8, 'O'); c.put(26, 8, 'O')
    c.fill(30, 9, 37, 9, 'X')
    c.fill(30, 9, 31, 9, ' ')
    for (x, y) in [(6, 4), (9, 2), (14, 3), (19, 2), (24, 4), (28, 3), (33, 5), (35, 10),
                   (33, 15), (27, 13), (22, 16), (12, 14), (6, 13), (17, 17), (10, 18), (3, 6), (35, 3)]:
        c.put(x, y, '*')
    c.exit_room(1, 1, 1, 3, 3, 3)
    return c

def cave_h4():
    # H4 - Two magic-wall segments with boulders above; exit on the right.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.hline(8, 29, 9, 'X')
    c.fill(12, 9, 14, 9, '%'); c.fill(22, 9, 24, 9, '%')
    c.fill(10, 8, 16, 8, '.'); c.fill(20, 8, 26, 8, '.')
    c.fill(10, 7, 16, 7, 'O'); c.fill(20, 7, 26, 7, 'O')
    c.put(6, 8, 'O'); c.put(28, 8, 'O')
    c.fill(30, 9, 37, 9, 'X')
    c.fill(30, 9, 31, 9, ' ')
    for (x, y) in [(6, 4), (9, 2), (14, 3), (19, 2), (24, 4), (28, 3), (33, 5), (35, 10),
                   (33, 15), (27, 13), (22, 16), (12, 14), (6, 13), (17, 17), (10, 18), (3, 6), (35, 3)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c

def cave_h5():
    # H5 - Magic wall at the bottom shelf; boulders above; exit on the left; jewels scattered.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.hline(8, 29, 14, 'X')
    c.fill(17, 14, 20, 14, '%')
    c.fill(15, 13, 22, 13, '.')
    c.fill(15, 12, 22, 12, 'O')
    c.put(10, 13, 'O'); c.put(26, 13, 'O')
    c.fill(30, 14, 37, 14, 'X')
    c.fill(30, 14, 31, 14, ' ')
    for (x, y) in [(6, 4), (9, 2), (14, 3), (19, 2), (24, 4), (28, 3), (33, 5), (35, 10),
                   (33, 15), (27, 13), (22, 16), (12, 14), (6, 13), (17, 17), (10, 18), (3, 6), (35, 3)]:
        c.put(x, y, '*')
    c.exit_room(1, 1, 1, 3, 3, 3)
    return c


def cave_i2():
    # I2 - Jewels in two vertical corridors; boulder rows on the sides.
    c = Cave()
    c.fill(0, 9, 3, 11, ' ')
    c.put(2, 10, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.fill(6, 3, 10, 6, 'X'); c.fill(26, 3, 30, 6, 'X')
    c.boulder_row(6, 10, 2, 2); c.boulder_row(26, 30, 2, 2)
    c.fill(16, 9, 21, 12, 'X')
    c.boulder_row(16, 21, 8, 2)
    pts = [(5, 3), (6, 6), (4, 15), (9, 9), (12, 12), (14, 16), (17, 4), (20, 6), (22, 11), (25, 14),
           (28, 16), (30, 7), (33, 9), (35, 13), (34, 17), (29, 11), (22, 17), (16, 18), (11, 18),
           (7, 17), (32, 15), (15, 8), (27, 9), (21, 15), (13, 5), (10, 14), (24, 3)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(14, 18, 16, '#'); c.hline(18, 22, 4, '#')
    return c

def cave_i3():
    # I3 - Three steel chambers with boulders on top; jewels in the open field.
    c = Cave()
    c.fill(0, 9, 3, 11, ' ')
    c.put(2, 10, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.fill(4, 3, 8, 6, 'X'); c.fill(15, 3, 19, 6, 'X'); c.fill(26, 3, 30, 6, 'X')
    c.boulder_row(4, 8, 2, 2); c.boulder_row(15, 19, 2, 2); c.boulder_row(26, 30, 2, 2)
    pts = [(2, 4), (10, 8), (12, 14), (20, 9), (22, 16), (31, 8), (33, 12), (35, 17),
           (6, 17), (9, 13), (14, 18), (18, 12), (24, 17), (28, 13), (11, 3), (23, 4), (34, 5), (16, 15)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(10, 14, 10, '#'); c.hline(21, 25, 11, '#')
    return c

def cave_i4():
    # I4 - Jewels in a ring around a central steel block; boulder rows top and bottom.
    c = Cave()
    c.fill(0, 9, 3, 11, ' ')
    c.put(2, 10, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    c.fill(16, 8, 21, 13, 'X')
    c.boulder_row(16, 21, 7, 2); c.boulder_row(16, 21, 14, 2)
    pts = [(5, 4), (8, 7), (11, 3), (14, 6), (24, 5), (27, 8), (30, 4), (33, 7),
           (5, 16), (8, 13), (11, 17), (14, 14), (24, 16), (27, 13), (30, 17), (33, 14),
           (3, 10), (35, 10), (18, 2), (19, 19)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(4, 12, 12, '#'); c.hline(24, 32, 12, '#')
    return c

def cave_i5():
    # I5 - Open field with scattered boulders and a brick maze in the middle.
    c = Cave()
    c.fill(0, 9, 3, 11, ' ')
    c.put(2, 10, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    for (x, y) in [(8, 4), (12, 7), (16, 3), (20, 8), (24, 4), (28, 7), (32, 3)]:
        c.put(x, y, 'O')
    pts = [(4, 2), (7, 6), (10, 3), (13, 8), (17, 5), (21, 2), (25, 6), (29, 3), (33, 7),
           (5, 12), (8, 15), (11, 11), (14, 16), (18, 13), (22, 17), (26, 12), (30, 16), (34, 13),
           (6, 18), (15, 18), (23, 18), (31, 18)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.box(12, 9, 24, 13, '#')
    c.put(18, 9, '.'); c.put(18, 13, '.')
    return c

def cave_j2():
    # J2 - Vertical lanes instead of horizontal; fireflies in the lanes.
    c = Cave()
    for x in (5, 10, 15, 20, 25, 30, 35):
        c.vline(x, 0, 19, '#')
    for x in (5, 10, 15, 20, 25, 30, 35):
        for y in (3, 9, 15):
            c.put(x, y, '.')
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 2, 'P')
    for (x, y) in [(7, 4), (12, 7), (17, 12), (22, 2), (27, 9), (32, 14)]:
        c.put(x, y, 'F')
    c.box(0, 17, 4, 19); c.put(2, 17, ' '); c.put(2, 18, 'E')
    pts = [(3, 1), (3, 6), (3, 12), (8, 3), (8, 10), (8, 16), (13, 5), (13, 13), (13, 18),
           (18, 2), (18, 8), (18, 15), (23, 4), (23, 11), (23, 17), (28, 6), (28, 13), (33, 3), (33, 16)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(6, 9, 5, 'X'); c.boulder_row(7, 8, 4, 2)
    c.hline(18, 21, 12, 'X'); c.boulder_row(19, 20, 11, 2)
    return c

def cave_j3():
    # J3 - Two horizontal lanes with a central open area and fireflies.
    c = Cave()
    c.hline(0, 37, 6, '#'); c.hline(0, 37, 14, '#')
    c.fill(4, 6, 5, 6, '.'); c.fill(32, 6, 33, 6, '.')
    c.fill(4, 14, 5, 14, '.'); c.fill(32, 14, 33, 14, '.')
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 2, 'P')
    for (x, y) in [(10, 3), (20, 4), (30, 2), (8, 9), (18, 10), (28, 9), (12, 17), (22, 16), (32, 17)]:
        c.put(x, y, 'F')
    c.box(0, 17, 4, 19); c.put(2, 17, ' '); c.put(2, 18, 'E')
    pts = [(6, 2), (14, 3), (24, 2), (34, 3), (6, 9), (12, 10), (20, 9), (26, 10), (34, 9),
           (6, 16), (14, 17), (24, 16), (34, 17), (2, 5), (36, 5), (2, 12), (36, 12)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(8, 11, 2, 'X'); c.boulder_row(9, 10, 1, 2)
    c.hline(28, 31, 17, 'X'); c.boulder_row(29, 30, 16, 2)
    return c

def cave_j4():
    # J4 - Three lanes with different heights and dirt gaps; fireflies scattered.
    c = Cave()
    for y in (4, 9, 15):
        c.hline(0, 37, y, '#')
    c.fill(2, 4, 3, 4, '.'); c.fill(34, 4, 35, 4, '.')
    c.fill(18, 9, 19, 9, '.'); c.fill(34, 9, 35, 9, '.')
    c.fill(2, 15, 3, 15, '.'); c.fill(18, 15, 19, 15, '.')
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 2, 'P')
    for (x, y) in [(10, 2), (24, 3), (30, 7), (8, 12), (22, 11), (30, 17)]:
        c.put(x, y, 'F')
    c.box(0, 17, 4, 19); c.put(2, 17, ' '); c.put(2, 18, 'E')
    pts = [(6, 1), (14, 2), (22, 1), (30, 2), (6, 7), (12, 6), (20, 7), (26, 6), (32, 7),
           (6, 12), (12, 13), (20, 12), (26, 13), (32, 12), (8, 17), (16, 17), (24, 17), (32, 17)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(6, 9, 1, 'X'); c.boulder_row(7, 8, 0, 2)
    c.hline(20, 23, 15, 'X'); c.boulder_row(21, 22, 14, 2)
    return c

def cave_j5():
    # J5 - Single long lane with detours; fireflies at the ends.
    c = Cave()
    c.hline(0, 37, 10, '#')
    c.fill(10, 10, 11, 10, '.'); c.fill(30, 10, 31, 10, '.')
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 2, 'P')
    c.box(33, 17, 37, 19); c.put(35, 17, ' '); c.put(35, 18, 'E')
    # detours above and below
    c.fill(8, 3, 12, 8, '.'); c.fill(20, 12, 24, 17, '.'); c.fill(30, 3, 34, 8, '.')
    for (x, y) in [(5, 2), (15, 4), (25, 3), (35, 2), (7, 12), (15, 13), (25, 12), (35, 13)]:
        c.put(x, y, 'F')
    pts = [(6, 5), (9, 7), (12, 4), (16, 2), (19, 5), (22, 7), (26, 4), (29, 6), (32, 3),
           (8, 13), (11, 15), (14, 13), (18, 15), (21, 13), (24, 15), (28, 13), (31, 15), (34, 13)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.hline(14, 17, 5, 'X'); c.boulder_row(15, 16, 4, 2)
    c.hline(26, 29, 12, 'X'); c.boulder_row(27, 28, 11, 2)
    return c

def cave_k2():
    # K2 - Boulder shelves in a grid; jewels in the pockets.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    for y in (4, 9, 14):
        c.hline(6, 34, y, 'X')
        c.fill(7, y-1, 33, y-1, 'O')
    for x in (12, 24):
        c.vline(x, 2, 17, '#')
    pts = [(4, 2), (8, 6), (16, 2), (20, 6), (28, 2), (32, 6),
           (8, 11), (16, 11), (20, 11), (28, 11), (32, 11),
           (4, 16), (8, 16), (16, 16), (20, 16), (28, 16), (32, 16)]
    for (x, y) in pts:
        c.put(x, y, '*')
    # doorways in brick walls
    c.put(12, 6, '.'); c.put(12, 11, '.'); c.put(12, 16, '.')
    c.put(24, 6, '.'); c.put(24, 11, '.'); c.put(24, 16, '.')
    return c

def cave_k3():
    # K3 - Dense boulders in the top half; jewels scattered below.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    c.fill(6, 2, 34, 4, 'O')
    c.hline(6, 34, 5, 'X')
    c.fill(8, 7, 32, 7, 'O')
    c.hline(8, 32, 8, 'X')
    pts = [(5, 9), (9, 11), (13, 9), (17, 11), (21, 9), (25, 11), (29, 9), (33, 11),
           (5, 13), (9, 15), (13, 13), (17, 15), (21, 13), (25, 15), (29, 13), (33, 15),
           (7, 17), (15, 17), (23, 17), (31, 17)]
    for (x, y) in pts:
        c.put(x, y, '*')
    c.vline(18, 9, 16, '#')
    c.put(18, 12, '.')
    return c

def cave_k4():
    # K4 - Boulders in clusters; jewels in the gaps between clusters.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    for (bx, by) in [(6, 2), (14, 2), (22, 2), (30, 2), (6, 8), (14, 8), (22, 8), (30, 8), (6, 14), (14, 14), (22, 14), (30, 14)]:
        c.fill(bx, by, bx+3, by+2, 'O')
        c.hline(bx, bx+3, by+3, 'X')
    pts = [(4, 4), (10, 4), (18, 4), (26, 4), (34, 4),
           (4, 10), (10, 10), (18, 10), (26, 10), (34, 10),
           (4, 16), (10, 16), (18, 16), (26, 16), (34, 16)]
    for (x, y) in pts:
        c.put(x, y, '*')
    # doorways
    c.put(10, 5, '.'); c.put(18, 11, '.'); c.put(26, 17, '.')
    return c

def cave_k5():
    # K5 - Mixed: boulder shelves and brick walls in a checkerboard.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    for (x, y) in [(6, 3), (14, 3), (22, 3), (30, 3), (6, 8), (14, 8), (22, 8), (30, 8),
                   (6, 13), (14, 13), (22, 13), (30, 13)]:
        c.put(x, y, 'O')
    for (x, y) in [(9, 5), (17, 5), (25, 5), (33, 5), (9, 10), (17, 10), (25, 10), (33, 10),
                   (9, 15), (17, 15), (25, 15), (33, 15)]:
        c.put(x, y, '#')
    pts = [(4, 2), (12, 2), (20, 2), (28, 2), (36, 2),
           (4, 7), (12, 7), (20, 7), (28, 7), (36, 7),
           (4, 12), (12, 12), (20, 12), (28, 12), (36, 12),
           (4, 17), (12, 17), (20, 17), (28, 17), (36, 17)]
    for (x, y) in pts:
        c.put(x, y, '*')
    return c

def cave_l2():
    # L2 - Vaults in a row (horizontal); open top and bottom.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    def vault(x0, y0, x1, y1):
        c.box(x0, y0, x1, y1, '#')
        c.put((x0+x1)//2, y1, '.')
    vault(4, 2, 12, 7); vault(15, 2, 23, 7); vault(26, 2, 31, 7)
    for (x, y) in [(6, 4), (9, 4), (18, 4), (21, 4), (30, 4), (33, 4)]:
        c.put(x, y, '*')
    for (x, y) in [(3, 10), (7, 12), (11, 10), (16, 12), (20, 10), (24, 12), (29, 10), (33, 12)]:
        c.put(x, y, '*')
    c.hline(6, 10, 11, 'X'); c.boulder_row(7, 9, 10, 2)
    c.put(13, 5, 'F'); c.put(24, 5, 'F')
    return c

def cave_l3():
    # L3 - Vaults in a column (vertical); open left and right.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    def vault(x0, y0, x1, y1):
        c.box(x0, y0, x1, y1, '#')
        c.put(x1, (y0+y1)//2, '.')
    vault(6, 2, 14, 8); vault(6, 11, 14, 17); vault(20, 5, 28, 13)
    for (x, y) in [(8, 4), (11, 5), (8, 14), (11, 15), (22, 7), (25, 9), (22, 11), (25, 10)]:
        c.put(x, y, '*')
    for (x, y) in [(2, 4), (34, 6), (34, 12), (16, 3), (16, 15), (30, 4), (30, 14)]:
        c.put(x, y, '*')
    c.put(16, 8, 'F'); c.put(29, 9, 'F')
    c.hline(18, 22, 9, 'X'); c.boulder_row(19, 21, 8, 2)
    return c

def cave_l4():
    # L4 - Four small vaults in a 2x2 grid; jewels inside and outside.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    def vault(x0, y0):
        c.box(x0, y0, x0+6, y0+5, '#')
        c.put(x0+3, y0+5, '.')
        c.put(x0+1, y0+2, '*'); c.put(x0+4, y0+3, '*')
    for (x0, y0) in [(4, 2), (13, 2), (4, 10), (13, 10)]:
        vault(x0, y0)
    for (x, y) in [(22, 3), (26, 5), (30, 3), (22, 9), (26, 11), (30, 9),
                   (22, 15), (26, 17), (30, 15), (34, 6), (34, 12), (34, 18)]:
        c.put(x, y, '*')
    c.put(20, 6, 'F'); c.put(20, 14, 'F')
    c.hline(22, 26, 7, 'X'); c.boulder_row(23, 25, 6, 2)
    return c

def cave_l5():
    # L5 - Vaults connected by a single corridor; jewels in side pockets.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    def vault(x0, y0, x1, y1):
        c.box(x0, y0, x1, y1, '#')
        c.put((x0+x1)//2, y1, '.')
    vault(4, 2, 10, 6); vault(12, 9, 18, 13); vault(20, 2, 26, 6); vault(28, 9, 34, 13)
    for (x, y) in [(6, 4), (8, 4), (14, 11), (16, 11), (22, 4), (24, 4), (30, 11), (32, 11)]:
        c.put(x, y, '*')
    for (x, y) in [(2, 4), (10, 8), (18, 5), (26, 8), (34, 5), (2, 14), (10, 16), (18, 14), (26, 16)]:
        c.put(x, y, '*')
    c.put(11, 7, 'F'); c.put(27, 7, 'F')
    c.hline(4, 8, 14, 'X'); c.boulder_row(5, 7, 13, 2)
    return c



def cave_m2():
    # M2 - Amoeba on the right, butterflies on the left; jewels in the middle.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')
    c.box(33, 1, 36, 4); c.put(33, 2, ' '); c.put(34, 2, 'E')
    c.fill(25, 8, 32, 12, ' '); c.fill(26, 9, 31, 11, 'A')
    c.hline(25, 32, 7, '#'); c.hline(25, 32, 13, '#')
    c.fill(27, 7, 28, 7, '.'); c.fill(29, 13, 30, 13, '.')
    c.hline(2, 30, 6, 'X')
    c.fill(9, 6, 12, 6, ' ')
    c.boulder_row(4, 30, 5, 3)
    for (x, y) in [(4, 4), (8, 9), (12, 4), (16, 9), (20, 4), (24, 9), (28, 4), (32, 9)]:
        c.put(x, y, 'B')
    for (x, y) in [(15, 4), (15, 10), (15, 15), (22, 12), (26, 8), (30, 11), (31, 15), (34, 8),
                   (22, 17), (28, 3), (34, 3), (8, 3), (16, 17), (26, 17), (8, 16), (5, 16), (12, 4), (4, 17), (33, 18)]:
        c.put(x, y, '*')
    return c

def cave_m3():
    # M3 - Amoeba in the centre; butterflies on both sides; jewels around.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')
    c.box(1, 1, 4, 4); c.put(1, 2, ' '); c.put(2, 2, 'E')
    c.fill(15, 8, 22, 12, ' '); c.fill(17, 9, 20, 11, 'A')
    c.hline(15, 22, 7, '#'); c.hline(15, 22, 13, '#')
    c.fill(17, 7, 18, 7, '.'); c.fill(19, 13, 20, 13, '.')
    c.hline(2, 30, 6, 'X')
    c.fill(19, 6, 22, 6, ' ')
    c.boulder_row(4, 30, 5, 3)
    for (x, y) in [(6, 4), (10, 9), (14, 4), (24, 9), (28, 4), (32, 9), (35, 6), (3, 12)]:
        c.put(x, y, 'B')
    for (x, y) in [(5, 3), (9, 14), (13, 3), (24, 14), (28, 3), (32, 14), (35, 9), (7, 17),
                   (11, 17), (25, 17), (29, 17), (12, 4), (23, 4), (16, 16), (21, 16), (34, 17)]:
        c.put(x, y, '*')
    return c

def cave_m4():
    # M4 - Two amoeba blobs; butterflies in the middle; jewels on the edges.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')
    c.box(1, 1, 4, 4); c.put(1, 2, ' '); c.put(2, 2, 'E')
    c.fill(5, 8, 9, 11, ' '); c.fill(6, 9, 8, 10, 'A')
    c.fill(27, 8, 31, 11, ' '); c.fill(28, 9, 30, 10, 'A')
    c.hline(5, 9, 7, '#'); c.hline(5, 9, 12, '#')
    c.hline(27, 31, 7, '#'); c.hline(27, 31, 12, '#')
    c.fill(6, 7, 7, 7, '.'); c.fill(28, 12, 29, 12, '.')
    c.hline(2, 30, 6, 'X')
    c.fill(19, 6, 20, 6, '.')
    for (x, y) in [(3, 3), (7, 15), (11, 3), (15, 16), (19, 3), (23, 15), (27, 3), (31, 15),
                   (34, 6), (34, 12), (10, 18), (20, 18), (30, 18), (13, 9), (25, 9),
                   (12, 4), (16, 9), (20, 4), (24, 9), (14, 14), (18, 9), (22, 14)]: 
        c.put(x, y, '*')
    return c

def cave_m5():
    # M5 - Amoeba on the left in a deep pit; butterflies above; jewels scattered.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')
    c.box(33, 1, 36, 4); c.put(33, 2, ' '); c.put(34, 2, 'E')
    c.fill(3, 10, 8, 15, ' '); c.fill(4, 11, 7, 14, 'A')
    c.hline(3, 8, 9, '#'); c.hline(3, 8, 16, '#')
    c.fill(5, 9, 6, 9, '.'); c.fill(5, 16, 6, 16, '.')
    c.hline(2, 30, 6, 'X')
    c.fill(9, 6, 12, 6, ' ')
    c.boulder_row(4, 30, 5, 3)
    for (x, y) in [(12, 3), (16, 8), (20, 3), (24, 8), (28, 3), (32, 8)]:
        c.put(x, y, 'B')
    for (x, y) in [(10, 2), (14, 12), (18, 2), (22, 12), (26, 2), (30, 12), (34, 6),
                   (9, 17), (13, 17), (17, 17), (21, 17), (25, 17), (29, 17), (33, 17), (15, 4), (25, 4)]:
        c.put(x, y, '*')
    return c

def cave_n2():
    # N2 - Zigzag corridors: horizontal bands with alternating gaps.
    c = Cave()
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 1, 'P')
    c.exit_room(32, 16, 32, 18, 34, 18)
    for i, y in enumerate((4, 8, 12, 16)):
        if i % 2 == 0:
            c.hline(0, 28, y, 'X')
            c.fill(29, y, 31, y + 1, '.')
        else:
            c.hline(9, 37, y, 'X')
            c.fill(6, y, 8, y + 1, '.')
    for (x, y) in [(5, 2), (12, 2), (20, 6), (28, 6), (10, 10), (18, 10), (26, 14), (6, 14),
                   (14, 18), (22, 18), (30, 18), (34, 5), (2, 11), (35, 9)]:
        c.put(x, y, '*')
    return c

def cave_n3():
    # N3 - Zigzag bands with alternating gaps.
    c = Cave()
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 1, 'P')
    c.exit_room(32, 16, 32, 18, 34, 18)
    for i, y in enumerate((4, 9, 14)):
        if i % 2 == 0:
            c.hline(0, 30, y, 'X')
            c.fill(31, y, 33, y + 1, '.')
        else:
            c.hline(7, 37, y, 'X')
            c.fill(4, y, 6, y + 1, '.')
    for (x, y) in [(5, 2), (12, 2), (20, 6), (28, 6), (10, 11), (18, 11), (26, 16), (6, 16),
                   (14, 18), (22, 18), (30, 18), (34, 5), (2, 11)]:
        c.put(x, y, '*')
    return c

def cave_n4():
    # N4 - Zigzag with wider corridors.
    c = Cave()
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 1, 'P')
    c.exit_room(32, 16, 32, 18, 34, 18)
    for i, y in enumerate((5, 10, 15)):
        if i % 2 == 0:
            c.hline(0, 26, y, 'X')
            c.fill(27, y, 29, y + 1, '.')
        else:
            c.hline(11, 37, y, 'X')
            c.fill(8, y, 10, y + 1, '.')
    for (x, y) in [(4, 2), (12, 2), (20, 7), (28, 7), (6, 12), (14, 12), (22, 17), (30, 17),
                   (34, 5), (2, 11)]:
        c.put(x, y, '*')
    return c

def cave_n5():
    # N5 - Zigzag with diagonal steel segments.
    c = Cave()
    c.fill(0, 0, 4, 2, ' ')
    c.put(2, 1, 'P')
    c.exit_room(32, 16, 32, 18, 34, 18)
    # diagonal segments
    for i in range(0, 30):
        c.put(4 + i, 2 + (i // 3), 'X')
    c.fill(4, 2, 5, 3, '.')
    for i in range(0, 30):
        c.put(8 + i, 9 + (i // 3), 'X')
    c.fill(35, 9, 36, 10, '.')
    for i in range(0, 12):
        c.put(4 + i, 16 + (i // 4), 'X')
    c.fill(4, 16, 5, 17, '.')
    for (x, y) in [(6, 1), (12, 4), (18, 7), (24, 10), (30, 13), (36, 16),
                   (5, 6), (11, 9), (17, 12), (23, 15), (29, 18)]:
        c.put(x, y, '*')
    for (x, y) in [(8, 3), (16, 6), (24, 9), (32, 12)]:
        c.put(x, y, 'F')
    c.put(10, 17, 'B')
    c.boulder_row(17, 21, 17, 2)
    return c

def cave_o2():
    # O2 - Funnel rotated: narrow on the left, wide on the right.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    for i in range(9):
        c.put(29 - i, 4 + i, 'X')
        c.put(8 + i, 4 + i, 'X')
    c.fill(17, 13, 20, 13, '%')
    c.hline(8, 29, 14, 'X')
    c.fill(17, 14, 20, 14, '.')
    c.fill(15, 5, 22, 6, 'O')
    c.fill(16, 7, 21, 7, '.')
    c.fill(17, 8, 20, 8, 'O')
    c.fill(17, 9, 20, 10, '.')
    for (x, y) in [(10, 16), (14, 17), (18, 16), (22, 17), (26, 16), (30, 17), (12, 11), (25, 11),
                   (6, 8), (30, 8), (4, 13), (33, 12), (8, 4), (28, 4), (17, 18), (21, 18), (14, 9), (24, 9)]:
        c.put(x, y, '*')
    c.vline(35, 7, 14, '#')
    return c

def cave_o3():
    # O3 - Funnel with magic wall on the left side.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    for i in range(9):
        c.put(8 + i, 4 + i, 'X')
        c.put(29 - i, 4 + i, 'X')
    c.fill(8, 14, 11, 14, '%')
    c.hline(8, 29, 14, 'X')
    c.fill(8, 14, 11, 14, '.')
    c.fill(15, 5, 22, 6, 'O')
    c.fill(16, 7, 21, 7, '.')
    c.fill(17, 8, 20, 8, 'O')
    c.fill(17, 9, 20, 10, '.')
    for (x, y) in [(10, 16), (14, 17), (18, 16), (22, 17), (26, 16), (30, 17), (12, 11), (25, 11),
                   (6, 8), (30, 8), (4, 13), (33, 12), (8, 4), (28, 4), (17, 18), (21, 18), (14, 9), (24, 9)]:
        c.put(x, y, '*')
    c.vline(35, 7, 14, '#')
    return c

def cave_o4():
    # O4 - Double funnel: two narrow passages meeting in the middle.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 1, 32, 2, 34, 2)
    # left funnel
    for i in range(6):
        c.put(8 + i, 4 + i, 'X')
        c.put(14 - i, 4 + i, 'X')
    # right funnel
    for i in range(6):
        c.put(24 + i, 4 + i, 'X')
        c.put(30 - i, 4 + i, 'X')
    c.fill(15, 10, 23, 10, '%')
    c.hline(8, 30, 11, 'X')
    c.fill(15, 11, 23, 11, '.')
    c.fill(16, 6, 22, 7, 'O')
    c.fill(17, 8, 21, 8, '.')
    c.fill(18, 9, 20, 9, 'O')
    for (x, y) in [(6, 15), (10, 16), (14, 15), (18, 16), (22, 15), (26, 16), (30, 15),
                   (5, 8), (31, 8), (12, 4), (26, 4), (17, 18), (21, 18)]:
        c.put(x, y, '*')
    c.vline(35, 7, 14, '#')
    return c

def cave_o5():
    # O5 - Funnel with a brick maze below and magic wall at the bottom.
    c = Cave()
    c.fill(0, 17, 4, 19, ' ')
    c.put(2, 18, 'P')
    c.exit_room(32, 15, 32, 17, 34, 17)
    for i in range(9):
        c.put(8 + i, 4 + i, 'X')
        c.put(29 - i, 4 + i, 'X')
    c.fill(17, 13, 20, 13, '%')
    c.hline(8, 29, 14, 'X')
    c.fill(17, 14, 20, 14, '.')
    c.fill(15, 5, 22, 6, 'O')
    c.fill(16, 7, 21, 7, '.')
    c.fill(17, 8, 20, 8, 'O')
    c.fill(17, 9, 20, 10, '.')
    # brick maze below the funnel
    c.hline(4, 31, 16, '#')
    c.fill(10, 16, 12, 16, '.'); c.fill(24, 16, 26, 16, '.')
    for (x, y) in [(6, 17), (14, 17), (20, 17), (28, 17), (5, 12), (31, 12),
                   (10, 5), (14, 5), (18, 5), (22, 5), (26, 5), (30, 5)]:
        c.put(x, y, '*')
    for (x, y) in [(10, 16), (24, 16)]:
        pass
    c.vline(35, 7, 14, '#')
    return c

def cave_p2():
    # P2 - Boxes in a single row; magic roofs; jewels inside and between.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')

    def box_vault(x0, y0):
        x1, y1 = x0 + 7, y0 + 5
        c.box(x0, y0, x1, y1, 'X')
        c.fill(x0 + 2, y0, x1 - 2, y0, '%')
        c.put(x0 + 3, y1, ' ')
        c.put(x0 + 4, y1, ' ')
        c.fill(x0 + 1, y0 - 2, x1 - 1, y0 - 1, '.')
        c.fill(x0 + 2, y0 - 2, x1 - 2, y0 - 2, 'O')
        c.put(x0 + 1, y0 + 3, '*'); c.put(x1 - 1, y0 + 3, '*')

    for (x0, y0) in [(2, 5), (12, 5), (22, 5), (30, 5)]:
        box_vault(x0, y0)
    c.hline(1, 37, 12, 'X'); c.boulder_row(3, 35, 11, 3)
    for (x, y) in [(1, 2), (11, 1), (21, 2), (31, 1), (1, 16), (11, 16), (21, 16), (31, 16),
                   (6, 14), (16, 14), (26, 14), (36, 14)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c

def cave_p3():
    # P3 - Boxes in a 2x2 grid, magic roofs; jewels around.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')

    def box_vault(x0, y0):
        x1, y1 = x0 + 7, y0 + 5
        c.box(x0, y0, x1, y1, 'X')
        c.fill(x0 + 2, y0, x1 - 2, y0, '%')
        c.put(x0 + 3, y1, ' ')
        c.put(x0 + 4, y1, ' ')
        c.fill(x0 + 1, y0 - 2, x1 - 1, y0 - 1, '.')
        c.fill(x0 + 2, y0 - 2, x1 - 2, y0 - 2, 'O')
        c.put(x0 + 1, y0 + 3, '*'); c.put(x1 - 1, y0 + 3, '*')

    for (x0, y0) in [(3, 3), (27, 3), (3, 12), (27, 12)]:
        box_vault(x0, y0)
    c.hline(12, 22, 8, 'X'); c.boulder_row(13, 21, 7, 2)
    c.hline(12, 22, 16, 'X'); c.boulder_row(13, 21, 15, 2)
    for (x, y) in [(1, 1), (15, 1), (35, 1), (1, 9), (15, 9), (35, 9), (1, 18), (15, 18), (35, 18)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c

def cave_p4():
    # P4 - Boxes in a diamond layout; magic roofs; jewels inside.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')

    def box_vault(x0, y0):
        x1, y1 = x0 + 7, y0 + 5
        c.box(x0, y0, x1, y1, 'X')
        c.fill(x0 + 2, y0, x1 - 2, y0, '%')
        c.put(x0 + 3, y1, ' ')
        c.put(x0 + 4, y1, ' ')
        c.fill(x0 + 1, y0 - 2, x1 - 1, y0 - 1, '.')
        c.fill(x0 + 2, y0 - 2, x1 - 2, y0 - 2, '.')
        c.put(x0 + 1, y0 + 3, '*'); c.put(x1 - 1, y0 + 3, '*')
        c.put(x0 + 3, y0 + 1, '*'); c.put(x0 + 4, y0 + 1, '*')

    for (x0, y0) in [(15, 2), (3, 8), (27, 8), (15, 12)]:
        box_vault(x0, y0)
    for (x, y) in [(1, 2), (35, 2), (1, 17), (35, 17), (19, 10)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c

def cave_p5():
    # P5 - Boxes with different magic wall widths; jewels scattered.
    c = Cave()
    c.fill(17, 17, 21, 19, ' ')
    c.put(19, 18, 'P')

    def box_vault(x0, y0, mw):
        x1, y1 = x0 + 7, y0 + 5
        c.box(x0, y0, x1, y1, 'X')
        c.fill(x0 + mw, y0, x1 - mw, y0, '%')
        c.put(x0 + 3, y1, ' ')
        c.put(x0 + 4, y1, ' ')
        c.fill(x0 + 1, y0 - 2, x1 - 1, y0 - 1, '.')
        c.fill(x0 + 2, y0 - 2, x1 - 2, y0 - 2, 'O')
        c.put(x0 + 1, y0 + 3, '*'); c.put(x1 - 1, y0 + 3, '*')

    box_vault(3, 4, 1)
    box_vault(13, 4, 2)
    box_vault(23, 4, 1)
    box_vault(30, 4, 2)
    c.hline(1, 37, 11, 'X'); c.boulder_row(3, 35, 10, 3)
    for (x, y) in [(2, 1), (12, 1), (22, 1), (32, 1), (2, 13), (12, 13), (22, 13), (32, 13),
                   (7, 15), (17, 15), (27, 15), (37, 15)]:
        c.put(x, y, '*')
    c.exit_room(32, 16, 32, 18, 34, 18)
    return c


LEVELS = [
    # id, letter, ru, en, builder, required[5], time[5], diamondValue, seed
    ('A', 'A', 'Первый шаг', 'First Dig', cave_a, (5, 6, 7, 8, 9), (180, 160, 140, 125, 110), 10, 101),
    ('B', 'B', 'Каменные залы', 'Stone Halls', cave_b, (6, 7, 8, 9, 10), (200, 175, 155, 135, 120), 10, 202),
    ('C', 'C', 'Лабиринт', 'Labyrinth', cave_c, (10, 12, 14, 16, 18), (220, 195, 170, 150, 130), 10, 303),
    ('D', 'D', 'Бабочки', 'Butterflies', cave_d, (7, 8, 9, 10, 11), (200, 175, 155, 135, 120), 15, 404),
    ('E', 'E', 'Стражи', 'Guards', cave_e, (6, 7, 8, 9, 10), (200, 175, 155, 135, 120), 15, 505),
    ('F', 'F', 'Гнёзда светлячков', 'Firefly Dens', cave_f, (8, 9, 10, 11, 12), (210, 185, 165, 145, 125), 15, 606),
    ('G', 'G', 'Амёба', 'Amoeba', cave_g, (8, 9, 10, 11, 12), (220, 195, 170, 150, 130), 15, 707),
    ('H', 'H', 'Зачарованная стена', 'Enchanted Wall', cave_h, (8, 9, 10, 11, 12), (220, 195, 170, 150, 130), 15, 808),
    ('I', 'I', 'Жадность', 'Greed', cave_i, (10, 12, 14, 16, 18), (230, 205, 180, 160, 140), 15, 909),
    ('J', 'J', 'Тропы', 'Tracks', cave_j, (8, 9, 10, 11, 12), (210, 185, 165, 145, 125), 15, 1010),
    ('K', 'K', 'Толпа', 'Crowd', cave_k, (8, 9, 10, 11, 12), (210, 185, 165, 145, 125), 15, 1111),
    ('L', 'L', 'Стены', 'Walls', cave_l, (8, 9, 10, 11, 12), (220, 195, 170, 150, 130), 20, 1212),
    ('M', 'M', 'Апокалипсис', 'Apocalypse', cave_m, (8, 9, 10, 11, 12), (220, 195, 170, 150, 130), 20, 1313),
    ('N', 'N', 'Зигзаг', 'Zigzag', cave_n, (7, 8, 9, 10, 11), (210, 185, 165, 145, 125), 20, 1414),
    ('O', 'O', 'Воронка', 'Funnel', cave_o, (8, 9, 10, 11, 12), (220, 195, 170, 150, 130), 20, 1515),
    ('P', 'P', 'Волшебные шкатулки', 'Enchanted Boxes', cave_p, (10, 11, 12, 13, 14), (230, 205, 180, 160, 140), 25, 1616),
]


LAYOUT_BUILDERS = {
    'A': [cave_a, cave_a2, cave_a3, cave_a4, cave_a5],
    'B': [cave_b, cave_b2, cave_b3, cave_b4, cave_b5],
    'C': [cave_c, cave_c2, cave_c3, cave_c4, cave_c5],
    'D': [cave_d, cave_d2, cave_d3, cave_d4, cave_d5],
    'E': [cave_e, cave_e2, cave_e3, cave_e4, cave_e5],
    'F': [cave_f, cave_f2, cave_f3, cave_f4, cave_f5],
    'G': [cave_g, cave_g2, cave_g3, cave_g4, cave_g5],
    'H': [cave_h, cave_h2, cave_h3, cave_h4, cave_h5],
    'I': [cave_i, cave_i2, cave_i3, cave_i4, cave_i5],
    'J': [cave_j, cave_j2, cave_j3, cave_j4, cave_j5],
    'K': [cave_k, cave_k2, cave_k3, cave_k4, cave_k5],
    'L': [cave_l, cave_l2, cave_l3, cave_l4, cave_l5],
    'M': [cave_m, cave_m2, cave_m3, cave_m4, cave_m5],
    'N': [cave_n, cave_n2, cave_n3, cave_n4, cave_n5],
    'O': [cave_o, cave_o2, cave_o3, cave_o4, cave_o5],
    'P': [cave_p, cave_p2, cave_p3, cave_p4, cave_p5],
}

def main():
    lines = []
    lines.append("// AUTO-GENERATED by tools/gen_caves.py. Original cave layouts for Cosmic Boulder Dash.")
    lines.append("// Do not edit by hand: change the generator or run tools/gen_caves.py again.")
    lines.append("import type { LevelDef } from '../game/simulation';")
    lines.append("")
    lines.append("export const LEVELS: LevelDef[] = [")
    for (lid, letter, ru, en, fn, req, time, val, seed) in LEVELS:
        # For caves A-D build 5 distinct layouts; others keep a single layout.
        if lid in LAYOUT_BUILDERS:
            variants = [f() for f in LAYOUT_BUILDERS[lid]]
            layout_rows = [v.rows() for v in variants]
            rows = layout_rows[0]
        else:
            layout_rows = None
            rows = fn().rows()
        lines.append("  {")
        lines.append(f"    id: '{lid}',")
        lines.append(f"    letter: '{letter}',")
        lines.append(f"    nameRu: '{ru}',")
        lines.append(f"    nameEn: '{en}',")
        lines.append("    rows: [")
        for r in rows:
            lines.append(f"      '{r}',")
        lines.append("    ],")
        if layout_rows is not None:
            lines.append("    layouts: [")
            for lr in layout_rows:
                lines.append("      [")
                for r in lr:
                    lines.append(f"        '{r}',")
                lines.append("      ],")
            lines.append("    ],")
        lines.append(f"    required: [{', '.join(map(str, req))}],")
        lines.append(f"    time: [{', '.join(map(str, time))}],")
        lines.append(f"    diamondValue: {val},")
        lines.append(f"    seed: {seed},")
        lines.append("  },")
    lines.append("];")
    lines.append("")
    out = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'caves.ts'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text('\n'.join(lines), encoding='utf-8')
    print(f"Wrote {out} ({len(LEVELS)} caves)")


if __name__ == '__main__':
    main()
