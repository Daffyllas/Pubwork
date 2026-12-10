// The Library page: search the words in a whole folder of .pub files.
export default {
  slugs: { library: 'search-pub-files' },
  nav: { library: 'Search a folder of .pub files' },
  pages: {
    library: {
      title: "Search the text inside your Publisher (.pub) files – free | Pubwork",
      desc: "Pick a folder of old Publisher files and search the words inside them: names, dates, anything. See each file as a small picture, open the one you need, or convert several to PDF. Free, and your files stay on your computer.",
      h1: "Search inside your Publisher files",
      lede: "Looking for that flyer from a few years back? Pick the folder where you keep your .pub files, type a word you remember from it, and Pubwork shows you which files have it.",
      cta: 'Choose a folder of .pub files', ctaHint: 'Folders inside it are read too. Nothing is uploaded.',
      steps: [
        ['Choose the folder', 'Pick the folder where your newsletters, flyers and menus are. Pubwork reads each file once, on your computer.'],
        ['Search for any word', 'Type a name, a date or a few words. You see every file that has them, with the words shown and the page they are on.'],
        ['Open, print or convert', 'Click a file to open it at that page, or tick several and convert them all to PDF or Word.'],
      ],
      why: [
        ["Pictures, not file names", "You see the first page of each file, so you don’t have to guess which one “newsletter final 2” was."],
        ["It reads what’s inside", "Pubwork searches the words on every page, not just the file name."],
        ["Your files stay with you", "Nothing is uploaded. What Pubwork keeps for the search stays in this browser, and one click removes it."],
      ],
      faq: [
        ['How many files can it search?', 'Thousands. Reading takes a second or two per file the first time; after that, searching is instant and the library is there the next time you open Pubwork.'],
        ['Are my files uploaded?', 'No. They are read on your computer. The text and small pictures Pubwork keeps to search them stay in your browser.'],
        ['What happens when I add new files to the folder?', 'Click “Look for new files”. Only the new and changed files are read.'],
        ['Can I convert the files I find?', 'Yes. Tick the ones you want and click Convert. They are added to the list, ready to save as PDF, Word, JPG or PNG.'],
        ['Does it work on a Mac or a Chromebook?', 'Yes, in Chrome, Edge, Firefox and Safari. In Chrome and Edge Pubwork remembers the folder; in other browsers you choose it again when you want to open a file.'],
      ],
    },
  },
};
