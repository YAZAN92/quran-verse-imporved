import json

# Load JSON data from files
def load_json(path):
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)

# Extract Surah 1 words with their Tajweed annotations
def get_surah1(text_data, tajweed_data):
    # Filter for chapter 1 (keys like "1:verse:word")
    keys = [k for k in text_data if k.startswith('1:')]
    # Sort by verse and word index
    keys.sort(key=lambda x: tuple(map(int, x.split(':'))))
    # Pair each word with its Tajweed symbol (if available)
    return [(text_data[k]['text'], tajweed_data.get(k, {}).get('text', '')) for k in keys]

# Print Surah 1 with Tajweed annotations
def print_surah1(words_with_tajweed):
    for word, tajweed in words_with_tajweed:
        print(f"{word}{tajweed}", end=' ')
    print()

if __name__ == '__main__':
    word_data = load_json('V4-word-by-word.json')
    tajweed_data = load_json('V4-tajweed.json')
    surah1 = get_surah1(word_data, tajweed_data)
    print_surah1(surah1)
