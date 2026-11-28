# -*- coding: utf-8 -*-
"""Виселица (Hangman) — консольная игра на Python."""

import random

# Словарь слов по категориям
WORDS = {
    "животные": ["собака", "кот", "тигр", "слон", "жираф", "обезьяна", "волк", "медведь"],
    "фрукты": ["яблоко", "банан", "апельсин", "груша", "вишня", "арбуз", "лимон"],
    "страны": ["россия", "франция", "япония", "бразилия", "канада", "египет"],
}

HANGMAN_PICS = [
    """
     +---+
     |   |
         |
         |
         |
         |
    ========
    """,
    """
     +---+
     |   |
     O   |
         |
         |
         |
    ========
    """,
    """
     +---+
     |   |
     O   |
     |   |
         |
         |
    ========
    """,
    """
     +---+
     |   |
     O   |
    /|   |
         |
         |
    ========
    """,
    """
     +---+
     |   |
     O   |
    /|\\  |
         |
         |
    ========
    """,
    """
     +---+
     |   |
     O   |
    /|\\  |
    /    |
         |
    ========
    """,
    """
     +---+
     |   |
     O   |
    /|\\  |
    / \\  |
         |
    ========
    """,
]

MAX_ATTEMPTS = len(HANGMAN_PICS) - 1  # 6 попыток


def choose_word():
    """Выбирает случайную категорию и слово."""
    category = random.choice(list(WORDS.keys()))
    word = random.choice(WORDS[category])
    return word, category


def play_round():
    """Одна партия. Возвращает True, если игрок победил."""
    word, category = choose_word()
    guessed = set()          # уже названные буквы
    wrong = []               # неправильные буквы
    revealed = ["_" for _ in word]

    print("\n=== ВИСЕЛИЦА ===")
    print(f"Категория: {category}")
    print(f"Слово: {' '.join(revealed)}")

    while True:
        print(HANGMAN_PICS[len(wrong)])
        print(f"Слово:  {' '.join(revealed)}")
        print(f"Ошибки ({len(wrong)}/{MAX_ATTEMPTS}): {', '.join(wrong) or '—'}")

        if "_" not in revealed:
            print(f"\n🎉 Победа! Слово: {word}")
            return True
        if len(wrong) >= MAX_ATTEMPTS:
            print(f"\n💀 Проигрыш! Слово было: {word}")
            return False

        letter = input("Ваша буква: ").strip().lower()

        # --- проверки ввода ---
        if len(letter) != 1 or not letter.isalpha():
            print("⚠ Введите одну русскую букву.")
            continue
        if letter in guessed:
            print("⚠ Эта буква уже называлась.")
            continue

        guessed.add(letter)

        if letter in word:
            print(f"✅ Есть буква «{letter}»!")
            for i, ch in enumerate(word):
                if ch == letter:
                    revealed[i] = letter
        else:
            print(f"❌ Нет буквы «{letter}».")
            wrong.append(letter)


def main():
    """Главное меню игры."""
    print("Добро пожаловать в игру «Виселица»!")
    print("Отгадывайте буквы, чтобы составить слово.")
    print("У вас 6 попыток на ошибку.\n")

    wins = losses = 0
    while True:
        if play_round():
            wins += 1
        else:
            losses += 1

        print(f"\nСчёт — побед: {wins}, поражений: {losses}")
        again = input("Ещё раз? (д/н): ").strip().lower()
        if again not in ("д", "да", "y", "yes"):
            print("Спасибо за игру! 👋")
            break


if __name__ == "__main__":
    main()
