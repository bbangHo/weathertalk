// config-plugins는 jest-expo 환경에서 ESM 의존성 때문에 못 불러와 막아 둔다(테스트 대상은 스타일 변환뿐)
jest.mock('expo/config-plugins', () => ({ withAndroidStyles: jest.fn() }));
const { toLightTheme } = require('../withLightTheme');

it('AppTheme의 DayNight 부모를 Light로 바꾼다', () => {
  const styles = { resources: { style: [{ $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' } }] } };

  expect(toLightTheme(styles).resources.style[0].$.parent).toBe('Theme.AppCompat.Light.NoActionBar');
});

it('확인 창 버튼 색을 앱의 파랑으로 한 번만 넣는다', () => {
  const styles = { resources: { style: [{ $: { name: 'AppTheme', parent: 'Theme.AppCompat.Light.NoActionBar' } }] } };

  expect(toLightTheme(toLightTheme(styles)).resources.style[0].item).toEqual([{ $: { name: 'colorAccent' }, _: '#2F6FED' }]);
});
