/**
 * The words on the page. English toggle labels are Meet's own, from its public page code. The rest is plausible
 * wording: what matters is that it is different, not that it is exact.
 */
import type { Language } from './look';

export interface Words {
  micOff: string; // the action: turns it off, so it is on now
  micOn: string;
  micProblem: string;
  cameraOff: string;
  cameraOn: string;
  cameraProblem: string;
  moreInfo: string;
  locked: string;
  ctrl: string;
  micSettings: string;
  cameraSettings: string;
  join: string;
  askToJoin: string;
  waiting: string;
  reconnecting: string;
  leave: string;
  chat: string;
  people: string;
  present: string;
  hand: string;
  more: string;
  effects: string;
  ready: string;
  muteSomeone: (name: string) => string;
  left: string;
  removed: string;
  cantJoin: string;
  rejoin: string;
  home: string;
  newMeeting: string;
}

export const WORDS: Record<Language, Words> = {
  en: {
    micOff: 'Turn off microphone',
    micOn: 'Turn on microphone',
    micProblem: 'Microphone problem. Show more info',
    cameraOff: 'Turn off camera',
    cameraOn: 'Turn on camera',
    cameraProblem: 'Camera problem. Show more info',
    moreInfo: 'Show more info',
    locked: 'Your host has turned this off',
    ctrl: 'ctrl',
    micSettings: 'Audio settings',
    cameraSettings: 'Video settings',
    join: 'Join now',
    askToJoin: 'Ask to join',
    waiting: 'Please wait until a meeting host brings you into the call',
    reconnecting: 'You lost your network connection. Trying to reconnect.',
    leave: 'Leave call',
    chat: 'Chat with everyone',
    people: 'People',
    present: 'Share screen',
    hand: 'Raise hand',
    more: 'More options',
    effects: 'Backgrounds and effects',
    ready: "Your meeting's ready",
    muteSomeone: (name) => `Mute ${name}'s microphone`,
    left: 'You left the meeting',
    removed: "You've been removed from the meeting",
    cantJoin: "You can't join this video call",
    rejoin: 'Rejoin',
    home: 'Return to home screen',
    newMeeting: 'New meeting',
  },
  de: {
    micOff: 'Mikrofon ausschalten',
    micOn: 'Mikrofon einschalten',
    micProblem: 'Mikrofonproblem. Weitere Informationen anzeigen',
    cameraOff: 'Kamera ausschalten',
    cameraOn: 'Kamera einschalten',
    cameraProblem: 'Kameraproblem. Weitere Informationen anzeigen',
    moreInfo: 'Weitere Informationen anzeigen',
    locked: 'Vom Organisator deaktiviert',
    ctrl: 'Strg',
    micSettings: 'Audioeinstellungen',
    cameraSettings: 'Videoeinstellungen',
    join: 'Jetzt teilnehmen',
    askToJoin: 'Teilnahme anfragen',
    waiting: 'Bitte warte, bis dich ein Organisator in die Besprechung lässt',
    reconnecting: 'Die Netzwerkverbindung wurde unterbrochen. Verbindung wird wiederhergestellt.',
    leave: 'Anruf verlassen',
    chat: 'Mit allen chatten',
    people: 'Personen',
    present: 'Bildschirm teilen',
    hand: 'Hand heben',
    more: 'Weitere Optionen',
    effects: 'Hintergründe und Effekte',
    ready: 'Deine Besprechung ist bereit',
    muteSomeone: (name) => `Mikrofon von ${name} stummschalten`,
    left: 'Du hast die Besprechung verlassen',
    removed: 'Du wurdest aus der Besprechung entfernt',
    cantJoin: 'Du kannst an diesem Videoanruf nicht teilnehmen',
    rejoin: 'Wieder teilnehmen',
    home: 'Zurück zum Startbildschirm',
    newMeeting: 'Neue Besprechung',
  },
  ja: {
    micOff: 'マイクをオフにする',
    micOn: 'マイクをオンにする',
    micProblem: 'マイクに問題があります。詳細を表示します',
    cameraOff: 'カメラをオフにする',
    cameraOn: 'カメラをオンにする',
    cameraProblem: 'カメラに問題があります。詳細を表示します',
    moreInfo: '詳細を表示',
    locked: '主催者によって無効にされています',
    ctrl: 'ctrl',
    micSettings: '音声の設定',
    cameraSettings: '動画の設定',
    join: '今すぐ参加',
    askToJoin: '参加をリクエスト',
    waiting: '主催者が参加を許可するまでお待ちください',
    reconnecting: 'ネットワーク接続が切断されました。再接続しています。',
    leave: '通話から退出',
    chat: '全員とチャット',
    people: 'ユーザー',
    present: '画面を共有',
    hand: '挙手する',
    more: 'その他のオプション',
    effects: '背景とエフェクト',
    ready: '会議の準備ができました',
    muteSomeone: (name) => `${name} さんのマイクをミュート`,
    left: '会議から退出しました',
    removed: '会議から削除されました',
    cantJoin: 'このビデオ通話には参加できません',
    rejoin: '再参加',
    home: 'ホーム画面に戻る',
    newMeeting: '新しい会議',
  },
};
