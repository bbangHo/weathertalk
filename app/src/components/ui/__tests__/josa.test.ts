import { withDirection, withTopic } from '../josa';

it('받침에 따라 은/는, 으로/로를 붙인다', () => {
  expect(withTopic('역삼1동')).toBe('역삼1동은');
  expect(withTopic('행운')).toBe('행운은');
  expect(withTopic('서초')).toBe('서초는');
  expect(withDirection('조금 추움')).toBe('조금 추움으로');
  expect(withDirection('딱 좋아요')).toBe('딱 좋아요로');
  expect(withDirection('바람 세게 불어요')).toBe('바람 세게 불어요로');
  expect(withDirection('서울')).toBe('서울로');
});
