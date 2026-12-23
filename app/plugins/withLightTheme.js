// 앱은 라이트 모드만 쓴다. 기본 DayNight 테마를 그대로 두면 다크 모드 폰에서 Android 확인 창이 어둡게 뜬다.
const { withAndroidStyles } = require('expo/config-plugins');

function toLightTheme(styles) {
  for (const style of styles.resources.style ?? []) {
    if (style.$.name === 'AppTheme') {
      style.$.parent = style.$.parent.replace('.DayNight.', '.Light.');
      // 확인 창 버튼 색. tokens.ts의 colors.primary와 같은 값
      style.item = [
        ...(style.item ?? []).filter((item) => item.$.name !== 'colorAccent'),
        { $: { name: 'colorAccent' }, _: '#2F6FED' },
      ];
    }
  }
  return styles;
}

module.exports = (config) =>
  withAndroidStyles(config, (mod) => {
    mod.modResults = toLightTheme(mod.modResults);
    return mod;
  });
module.exports.toLightTheme = toLightTheme;
