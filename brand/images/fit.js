// Sets every line of the notice to one width, and makes all of them smaller if they are too high together.
const WIDTH = 0.885,
  HEIGHT = 0.66;
void document.fonts.load('700 16px "Google Sans Flex"').then(() => {
  const notice = document.querySelector('.notice');
  const lines = [...notice.children];
  const gap = parseFloat(getComputedStyle(notice).rowGap) * (lines.length - 1);
  for (const line of lines) {
    line.style.fontSize = '100px';
    line.style.fontSize = `${(100 * WIDTH * notice.clientWidth) / line.offsetWidth}px`;
  }
  const height = lines.reduce((sum, line) => sum + line.offsetHeight, 0);
  const scale = Math.min(1, (HEIGHT * notice.clientHeight - gap) / height);
  for (const line of lines) line.style.fontSize = `${parseFloat(line.style.fontSize) * scale}px`;
});
