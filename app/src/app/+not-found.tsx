// 없는 주소로 들어오면(웹) expo-router 기본 영어 화면 대신 홈으로 보낸다.
import { Redirect } from 'expo-router';

import { routes } from '@/navigation/routes';

export default function NotFound() {
  return <Redirect href={routes.home()} />;
}
