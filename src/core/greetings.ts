// 新しいログ出力に最初から入る文字。作るときに1つ選び、そのあとは普通の文字列
const GREETINGS = ["ようこそ……『男の世界』へ……", "ようこそジャパリパークへ", "Good Morning World!", "おはヨーデル", "いらっ射○"];
export const randomGreeting = () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)];
