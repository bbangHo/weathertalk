// config-plugins는 jest-expo 환경에서 ESM 의존성 때문에 못 불러와 막아 둔다(테스트 대상은 스타일 변환뿐)
jest.mock('expo/config-plugins', () => ({ withAndroidStyles: jest.fn() }));
const { toLightTheme } = require('../withLightTheme');

it('AppTheme의 DayNight 부모를 Light로 바꾼다', () => {
  const styles = { resources: { style: [{ $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' } }] } };

  expect(toLightTheme(styles).resources.style[0].$.parent).toBe('Theme.AppCompat.Light.NoActionBar');
});
