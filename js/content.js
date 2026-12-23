// The one predefined message. Line breaks are kept.
export const CONTENT = {
  message: `Some people feel like a little universe of their own. A place where even the quietest moments feel special, where ordinary days become memories, and where a thousand little things somehow mean everything.
You’ll always be a little piece of poetry in my universe, Krishu. ♡`,
  seed: 7,
  soundtrack: null, // e.g. 'audio/theme.mp3'

  // Bright stars. `word` is matched without punctuation; `nth` picks a repeat (1 = first).
  // To fill one, drop a file with this exact name into img/ or video/.
  memories: [
    { word: 'universe',   nth: 1, type: 'image', src: 'img/memory1.jpg',   title: 'A little universe', note: '' },
    { word: 'special',    nth: 1, type: 'video', src: 'video/memory2.mp4', title: 'Quiet moments',     note: '' },
    { word: 'memories',   nth: 1, type: 'image', src: 'img/memory3.jpg',   title: 'Ordinary days',     note: '' },
    { word: 'everything', nth: 1, type: 'video', src: 'video/memory4.mp4', title: 'Everything',        note: '' },
    { word: 'poetry',     nth: 1, type: 'image', src: 'img/memory5.jpg',   title: 'Poetry',            note: '' },
    { word: 'Krishu',     nth: 1, type: 'image', src: 'img/memory6.jpg',   title: 'Krishu',            note: '' }
  ]
};
