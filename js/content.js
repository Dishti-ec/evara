/**
 * content.js — message content for Version A (Personal)
 *
 * PRD §5.1 Content file shape.
 *
 * HOW TO CUSTOMISE:
 *   1. Replace RECIPIENT, MESSAGE, and CLOSING_NOTE.
 *   2. For each checkpoint, set wordIndex (0-based word number in the message),
 *      a title, a note, and optionally photo/audio paths under /img and /audio.
 *   3. Add your own audio track reference or embed URL to SOUNDTRACK.
 *   4. Add more loading lines to LOADING_LINES.
 *
 * PRD §5.4 Privacy note:
 *   Before deploying, encrypt this file (and media) with AES-GCM via PBKDF2.
 *   Never commit plaintext personal content. Use the encrypt.html dev tool.
 *
 * Credits: concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

export const CONTENT = {
  /** Name shown on the lock screen and finale */
  recipient: 'Recipient Name',

  /**
   * The message, in plain Latin letters.
   * Digits, punctuation and non-Latin characters are stripped automatically.
   * Aim for 60–80 letters (roughly 1.5 minutes of weaving without memory stops).
   */
  message: 'I WROTE THIS SKY FOR YOU EVERY STAR IS A LETTER EVERY WORD A WORLD',

  /** Seeded random seed. Change to get a different sky layout. */
  seed: 7,

  /** Lines that fade in and out during the loading screen. */
  loadingLines: [
    'Gathering starlight…',
    'Mapping your constellation…',
    'Threading the letters…',
    'Almost ready…'
  ],

  /**
   * Background music.
   * Use a path to a local file (audio/theme.mp3) or an external embed URL.
   * Leave null to have no soundtrack.
   * PRD §5.2: use your own recordings or licensed tracks.
   */
  soundtrack: null,

  /**
   * Checkpoints — memory stars woven into the constellation.
   * wordIndex: 0-based index of the word in the message.
   * starIndex: 0 = word-start star; n = star after n-th letter of that word.
   * Aim for 4–7 checkpoints. (PRD §5.1)
   */
  checkpoints: [
    {
      wordIndex: 0,
      starIndex: 0,
      title:     'Where it began',
      note:      'Add your memory here — a few sentences about this moment.',
      photo:     null,            // e.g. 'img/memory1.jpg'
      audio:     null             // e.g. 'audio/voice1.m4a'
    },
    {
      wordIndex: 3,
      starIndex: 0,
      title:     'A moment to remember',
      note:      'Your note here.',
      photo:     null,
      audio:     null
    },
    {
      wordIndex: 6,
      starIndex: 0,
      title:     'Still shining',
      note:      'Your note here.',
      photo:     null,
      audio:     null
    }
  ],

  /**
   * Closing note shown after the full message is revealed in the finale.
   */
  closingNote: 'This sky was made just for you. Keep it somewhere safe.'
};
