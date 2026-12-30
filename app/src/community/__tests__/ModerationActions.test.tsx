// 신고 사유를 골라 보내고, 차단은 확인을 받은 뒤 보낸다.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { api } from '@/api';

import { ModerationActions } from '../ModerationActions';

describe('신고·차단', () => {
  afterEach(() => jest.restoreAllMocks());

  it('고른 사유로 신고한다', async () => {
    const post = jest.spyOn(api, 'post').mockResolvedValue(undefined as never);
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<ModerationActions target="comments" id="c1" onBlocked={() => undefined} />);
    fireEvent.press(screen.getByTestId('report-c1'));
    fireEvent.press(screen.getByTestId('reason-SPAM'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/v1/community/comments/c1/report', { reason: 'SPAM' }));
  });

  it('차단은 확인한 뒤에 보낸다', async () => {
    const post = jest.spyOn(api, 'post').mockResolvedValue(undefined as never);
    const onBlocked = jest.fn();
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === '차단')?.onPress?.();
    });
    render(<ModerationActions target="posts" id="p1" onBlocked={onBlocked} />);
    fireEvent.press(screen.getByTestId('block-p1'));
    await waitFor(() => expect(onBlocked).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith('/api/v1/community/posts/p1/block');
  });
});
