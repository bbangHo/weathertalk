// 릴리스 서명: 키 정보는 저장소 밖 properties 파일에서 읽는다(storeFile·storePassword·keyAlias·keyPassword).
// 파일 경로는 ~/.gradle/gradle.properties 의 WEATHERTALK_UPLOAD_KEY_PROPERTIES 로 준다.
// 이 값이 없으면 개발용 실행(debug)은 그대로 되지만, 릴리스 번들·APK 빌드는 실패시킨다.
// debug 키로 서명된 릴리스가 조용히 만들어져 Play 업로드에서야 거절되는 사고를 막기 위해서다(2026-11-28 도커 빌드에서 실제로 일어남).
const { withAppBuildGradle } = require('expo/config-plugins');

const PROP = 'WEATHERTALK_UPLOAD_KEY_PROPERTIES';

const RELEASE_SIGNING = `
        release {
            if (findProperty('${PROP}')) {
                def keyProps = new Properties()
                file(findProperty('${PROP}')).withInputStream { keyProps.load(it) }
                storeFile file(keyProps['storeFile'])
                storePassword keyProps['storePassword']
                keyAlias keyProps['keyAlias']
                keyPassword keyProps['keyPassword']
            }
        }`;

const RELEASE_GUARD = `

gradle.taskGraph.whenReady { graph ->
    def releaseTasks = graph.allTasks.findAll { it.name in ['bundleRelease', 'assembleRelease'] }
    if (!releaseTasks.isEmpty() && !findProperty('${PROP}')) {
        throw new GradleException('${PROP}가 없어 릴리스를 업로드 키로 서명할 수 없어요. ~/.gradle/gradle.properties(또는 GRADLE_USER_HOME)에 넣어 주세요.')
    }
}
`;

function addReleaseSigning(gradle) {
  if (gradle.includes(PROP)) return gradle;
  const withConfig = gradle.replace(/signingConfigs \{/, (m) => m + RELEASE_SIGNING);
  // buildTypes.release 안의 debug 서명만 바꾼다(템플릿 주석 바로 아래 줄)
  const out = withConfig.replace(
    /(signed-apk-android\.\s*\n\s*)signingConfig signingConfigs\.debug/,
    `$1signingConfig findProperty('${PROP}') ? signingConfigs.release : signingConfigs.debug`,
  );
  if (out === withConfig || withConfig === gradle) {
    throw new Error('withReleaseSigning: app/build.gradle 템플릿이 바뀌어 서명 설정을 넣지 못했어요');
  }
  return out + RELEASE_GUARD;
}

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    c.modResults.contents = addReleaseSigning(c.modResults.contents);
    return c;
  });
module.exports.addReleaseSigning = addReleaseSigning;
