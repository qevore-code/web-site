# -*- coding: utf-8 -*-
"""
Виселица (Hangman) на pygame.
Запуск:  python hangman_pygame.py
Управление: кликай буквы мышкой или жми их на клавиатуре.
"""

import random
import sys

import pygame

# ---------------------------------------------------------------- настройки
WIDTH, HEIGHT = 920, 660
FPS = 60

# цвета
BG = (24, 26, 33)
PANEL = (36, 39, 48)
FG = (235, 235, 235)
DIM = (140, 145, 160)
ACCENT = (255, 196, 61)
GREEN = (86, 200, 120)
RED = (230, 84, 84)
LETTER_BG = (52, 56, 68)
LETTER_HOVER = (74, 80, 96)

# слова по категориям
WORDS = {
    "животные": ["собака", "кот", "тигр", "слон", "жираф", "обезьяна", "волк", "медведь"],
    "фрукты": ["яблоко", "банан", "апельсин", "груша", "вишня", "арбуз", "лимон"],
    "страны": ["россия", "франция", "япония", "бразилия", "канада", "египет"],
}

ALPHABET = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"
MAX_MISTAKES = 6

# ---------------------------------------------------------------- инициализация
pygame.init()
screen = pygame.display.set_mode((WIDTH, HEIGHT))
pygame.display.set_caption("Виселица")
clock = pygame.time.Clock()

# шрифты (системные, с поддержкой кириллицы)
font_big = pygame.font.SysFont("segoeui", 64, bold=True)
font_mid = pygame.font.SysFont("segoeui", 34, bold=True)
font = pygame.font.SysFont("segoeui", 26)
font_small = pygame.font.SysFont("segoeui", 21)

# кнопки букв: сетка 6 x 6 (33 буквы + кнопка "Заново")
BTN_W, BTN_H, GAP = 62, 54, 8
LETTERS_X, LETTERS_Y = 400, 300
letter_buttons = []
for i, ch in enumerate(ALPHABET):
    col, row = i % 6, i // 6
    rect = pygame.Rect(
        LETTERS_X + col * (BTN_W + GAP),
        LETTERS_Y + row * (BTN_H + GAP),
        BTN_W, BTN_H,
    )
    letter_buttons.append([ch, rect, False])  # used flag

restart_rect = pygame.Rect(LETTERS_X, LETTERS_Y + 6 * (BTN_H + GAP) + 14, 6 * BTN_W + 5 * GAP, 42)


# ---------------------------------------------------------------- игровое состояние
def new_game():
    category = random.choice(list(WORDS))
    word = random.choice(WORDS[category])
    state = {
        "category": category,
        "word": word,
        "guessed": set(),     # отгаданные буквы
        "wrong": 0,           # число ошибок
        "status": "playing",  # playing | won | lost
    }
    for entry in letter_buttons:
        entry[2] = False
    return state


game = new_game()


def guess(state, letter):
    if state["status"] != "playing" or letter in state["guessed"]:
        return
    state["guessed"].add(letter)
    if letter not in state["word"]:
        state["wrong"] += 1
    if all(ch in state["guessed"] for ch in state["word"]):
        state["status"] = "won"
    elif state["wrong"] >= MAX_MISTAKES:
        state["status"] = "lost"


# ---------------------------------------------------------------- отрисовка
def draw_gallows(s, wrong):
    """Рисует вешалку и части тела по числу ошибок."""
    brown = (150, 110, 70)
    blue = (90, 150, 220)
    lw = 5
    # всегда: основание, стойка, перекладина, подвес
    pygame.draw.line(s, brown, (50, 560), (300, 560), lw)          # основание
    pygame.draw.line(s, brown, (100, 560), (100, 90), lw)          # стойка
    pygame.draw.line(s, brown, (100, 90), (230, 90), lw)           # перекладина
    pygame.draw.line(s, brown, (100, 130), (145, 90), lw)          # распорка
    pygame.draw.line(s, brown, (230, 90), (230, 130), lw)          # верёвка

    cx, cy = 230, 170  # центр головы
    if wrong >= 1:
        pygame.draw.circle(s, blue, (cx, cy), 40, lw)              # голова
    if wrong >= 2:
        pygame.draw.line(s, blue, (cx, cy + 40), (cx, cy + 150), lw)  # тело
    if wrong >= 3:
        pygame.draw.line(s, blue, (cx, cy + 70), (cx - 55, cy + 120), lw)  # левая рука
    if wrong >= 4:
        pygame.draw.line(s, blue, (cx, cy + 70), (cx + 55, cy + 120), lw)  # правая рука
    if wrong >= 5:
        pygame.draw.line(s, blue, (cx, cy + 150), (cx - 50, cy + 220), lw)  # левая нога
    if wrong >= 6:
        pygame.draw.line(s, blue, (cx, cy + 150), (cx + 50, cy + 220), lw)  # правая нога
        # грустное лицо
        pygame.draw.circle(s, blue, (cx - 14, cy - 8), 4, 0)
        pygame.draw.circle(s, blue, (cx + 14, cy - 8), 4, 0)
        pygame.draw.arc(s, blue, (cx - 20, cy + 4, 40, 26), 3.5, 6.0, 3)  # печаль


def draw(state):
    screen.fill(BG)

    # заголовок
    title = font_mid.render("ВИСЕЛИЦА", True, ACCENT)
    screen.blit(title, (50, 30))
    cat = font_small.render(f"Категория: {state['category']}", True, DIM)
    screen.blit(cat, (50, 74))

    # левая панель — вешалка
    pygame.draw.rect(screen, PANEL, (30, 110, 330, 490), border_radius=14)
    draw_gallows(state, state["wrong"])

    # счётчик ошибок
    err_txt = f"Ошибки: {state['wrong']} / {MAX_MISTAKES}"
    err_col = RED if state["wrong"] >= 4 else FG
    screen.blit(font.render(err_txt, True, err_col), (50, 616))

    # слово
    shown = " ".join(
        ch if ch in state["guessed"] or state["status"] != "playing" else "_"
        for ch in state["word"]
    )
    word_col = GREEN if state["status"] == "won" else (RED if state["status"] == "lost" else FG)
    word_surf = font_big.render(shown, True, word_col)
    screen.blit(word_surf, (LETTERS_X, 200))
    pygame.draw.line(screen, DIM, (LETTERS_X, 270), (LETTERS_X + 460, 270), 2)

    # кнопки букв
    mouse = pygame.mouse.get_pos()
    for ch, rect, used in letter_buttons:
        if used:
            color = GREEN if ch in state["word"] else (70, 40, 40)
        elif rect.collidepoint(mouse):
            color = LETTER_HOVER
        else:
            color = LETTER_BG
        pygame.draw.rect(screen, color, rect, border_radius=10)
        surf = font.render(ch, True, FG if not used else DIM)
        screen.blit(surf, surf.get_rect(center=rect.center))

    # кнопка «Заново»
    hov = restart_rect.collidepoint(mouse)
    pygame.draw.rect(screen, ACCENT if hov else LETTER_HOVER, restart_rect, border_radius=10)
    rt = font_small.render("Заново  (R)", True, BG if hov else FG)
    screen.blit(rt, rt.get_rect(center=restart_rect.center))

    # статус игры
    if state["status"] == "won":
        msg, col = f"ПОБЕДА! Слово: {state['word']}", GREEN
    elif state["status"] == "lost":
        msg, col = f"ПРОИГРЫШ! Слово было: {state['word']}", RED
    else:
        msg = "Жми букву мышкой или на клавиатуре"
        col = DIM
    surf = font_mid.render(msg, True, col)
    screen.blit(surf, (LETTERS_X, 570))

    pygame.display.flip()


# ---------------------------------------------------------------- главный цикл
while True:
    for event in pygame.event.get():
        if event.type == pygame.QUIT:
            pygame.quit()
            sys.exit()

        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            if restart_rect.collidepoint(event.pos):
                game = new_game()
            for entry in letter_buttons:
                ch, rect, used = entry
                if rect.collidepoint(event.pos) and not used:
                    entry[2] = True
                    guess(game, ch)

        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_r:
                game = new_game()
            elif event.key == pygame.K_ESCAPE:
                pygame.quit()
                sys.exit()
            else:
                ch = event.unicode.upper()
                if ch in ALPHABET:
                    for entry in letter_buttons:
                        if entry[0] == ch and not entry[2]:
                            entry[2] = True
                            guess(game, ch)

    draw(game)
    clock.tick(FPS)
