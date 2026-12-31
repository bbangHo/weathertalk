import { render, screen } from '@testing-library/react-native';

import { RecordProgressCard } from '../RecordProgress';

it('남은 횟수는 5에서 센 기록 수를 뺀 값이다', () => {
  render(<RecordProgressCard count={3} />);
  expect(screen.getByText('최근 30일 5번 중 3번 남겼어요')).toBeTruthy();
  expect(screen.getByText('2번 더 남기면 내 체감과 비교해요')).toBeTruthy();
});
