// app.json 위에 환경 변수로만 정하는 설정을 얹는다(.env는 Expo가 이 파일을 읽기 전에 불러온다).
// 카카오 네이티브 앱 키가 있을 때만 카카오 로그인 플러그인을 넣는다 — Android 매니페스트의 kakao{키}://oauth 스킴과 kakao_app_key 문자열.
// 구글 로그인은 Android에 플러그인이 필요 없다(웹 클라이언트 ID는 앱 코드가 EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID로 받는다).
module.exports = ({ config }) => {
  const kakaoAppKey = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY?.trim();
  if (!kakaoAppKey) {
    return config;
  }
  return { ...config, plugins: [...config.plugins, ['@react-native-seoul/kakao-login', { kakaoAppKey }]] };
};
