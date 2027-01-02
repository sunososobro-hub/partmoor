// 複製後先改這一個檔。數值、文字、要哪些零件都在這裡；玩法在 game.js，接線在 main.js。
export const GAME = {
  id: 'my-game',            // 存檔、統計、線上換版都用這個名字：小寫英數和 -，上線後不要再改
  title: '我的遊戲',
  tagline: '一句話說這是什麼',

  // partmoor 零件。加減之後跑 npm run parts，複製品和 pin 會一起換
  parts: ['startlog', 'device', 'loading', 'homepage', 'modelist', 'enter', 'screen', 'input', 'buttons', 'menu', 'loop', 'pause', 'pace', 'quality', 'sound', 'save', 'stats'],
  pin: null,                // 複製品是哪一版（40 碼 commit），npm run parts 會填；線上先拿這一版，拿不到用 partmoor/

  // 統計。null：什麼都不送。要開：{ url: '/api/ev', hosts: ['my-game.pages.dev'] }，後端見 README
  stats: null,

  fps: { phone: 30, paused: 10 },          // 一秒幾格；電腦在玩的時候照螢幕
  sharpness: [1, .75, .5],                 // 畫質三級，各用幾成像素
  saveSeconds: 2,                          // 玩的時候多久存一次（暫停、離開時也會存）

  // 首頁。action 是 main.js 裡的代號，版型見 partmoor 的 homepage
  home: {
    titleShape: .3,
    modes: [
      { id: 'resume', label: '繼續' },
      { id: 'play', label: '開始' },
    ],
  },
};
