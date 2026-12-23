// SCR-10 가입 (07 SCR-10, §3 흐름·규칙 1~3, §4 규칙 4, §6.2, 01 FR-MEM-02·03·12)
// 제공자 버튼은 providerLogin(Android: 카카오·구글, 키 없으면 "준비 중" / 웹·iOS: "준비 중" / 앱인토스: 토스 식별키). 개발 빌드에서만 개발 전용 로그인을 보여준다.
// 가입 중 푸시 권한을 묻지 않는다(§3 규칙 3).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ComponentProps, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api';
import { isApiError } from '@/api/errors';
import { AppText, Button } from '@/components/ui';
import { DEV_ENTRY_ENABLED } from '@/config/env';
import { pendingActionStore, type PendingKind } from '@/pending/pendingAction';
import { canAgreeToTossTerms, termsLink, TOSS_TERMS_V3 } from '@/auth/termsLink';
import { IS_TOSS_MINIAPP } from '@/platform/features';
import { openExternalLink } from '@/platform/openExternalLink';
import { restoreAfterSignup } from '@/pending/restore';
import { queryKeys } from '@/query/queryKeys';
import { generalStore, type TemperatureSensitivity } from '@/storage';
import { colors, radii, shadows, spacing } from '@/theme';

import {
  type AgreementInput,
  completeSignup,
  devLogin,
  getMyProfile,
  getTerms,
  type LoginResponse,
  reagreeTerms,
  SENSITIVITY_LABEL,
  SENSITIVITY_ORDER,
  type TermsResponse,
} from './api';
import { completeLogin, discardedNotice, type PostLoginDeps } from './completeLogin';
import { PROVIDER_BUTTONS, type ProviderButton } from './providerLogin';
import { signupSheet } from './signupSheet';
import { allRequiredAgreed, initialSignupState, signupReducer, termsKey, toAgreements } from './signupMachine';
import { termsStatus } from './termsStatus';

export type SignupScreenProps = {
  mode: 'signup' | 'reagree';
  /** 개발 전용 로그인 노출. 기본은 개발 빌드 여부(__DEV__) */
  devEntryEnabled?: boolean;
  /** 테스트에서 로그인 직후 처리를 바꿀 때 */
  postLoginDeps?: PostLoginDeps;
  /** 로그인 수단 버튼. 기본은 빌드 대상(providerLogin)의 버튼 */
  providerButtons?: ProviderButton[];
};

const SIGNUP_TICKET_INVALID = 'SIGNUP_TICKET_INVALID';

function errorMessage(error: unknown, fallback: string): string {
  return isApiError(error) && error.detail ? error.detail : fallback;
}

function closeSheet() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

export function SignupScreen({
  mode,
  devEntryEnabled = DEV_ENTRY_ENABLED,
  postLoginDeps,
  providerButtons = PROVIDER_BUTTONS,
}: SignupScreenProps) {
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(signupReducer, undefined, () =>
    initialSignupState(mode, termsStatus.getState().termsToReagree),
  );
  const [error, setError] = useState<string | null>(null);
  const finishedRef = useRef(false);
  const pendingKind = usePendingKind();

  useEffect(() => {
    signupSheet.setMounted(true);
    return () => {
      signupSheet.setMounted(false);
      if (finishedRef.current) {
        return;
      }
      // 닫기 제스처 등으로 끝내지 않고 닫힘: 가입 취소면 보류 행동만 지우고, 재동의 "나중에"면 입력을 복원한다.
      if (mode === 'signup') {
        pendingActionStore.clear().catch(() => undefined);
      } else {
        restoreAfterSignup(() => undefined).catch(() => undefined);
      }
    };
  }, [mode]);

  useEffect(() => {
    if (state.step === 'finished' && !finishedRef.current) {
      finishedRef.current = true;
      restoreAfterSignup(closeSheet).catch(() => undefined);
    }
  }, [state]);

  const handleLogin = useCallback(
    async (response: LoginResponse) => {
      if (response.registered && response.tokens) {
        const result = await completeLogin(response.tokens, response.member, postLoginDeps);
        const member = response.member ?? {
          memberId: '',
          nickname: '',
          temperatureSensitivity: 'NORMAL' as const,
          termsReagreementRequired: false,
          termsToReagree: [],
        };
        dispatch({ type: 'LOGGED_IN', member, discarded: result.discarded });
        return;
      }
      if (response.signupTicket) {
        const terms = response.terms ?? (await getTerms(api));
        dispatch({ type: 'SIGNUP_NEEDED', ticket: response.signupTicket.ticket, terms });
        return;
      }
      throw new Error('알 수 없는 로그인 응답');
    },
    [postLoginDeps],
  );

  const cancel = async () => {
    finishedRef.current = true;
    await pendingActionStore.clear().catch(() => undefined);
    closeSheet();
  };

  const sheet = state.step === 'provider';
  const signUp = async (agreements: AgreementInput[], sensitivity: TemperatureSensitivity) => {
    if (state.step !== 'terms') {
      return;
    }
    setError(null);
    try {
      const response = await completeSignup(api, {
        signupTicket: state.ticket,
        agreements,
        temperatureSensitivity: sensitivity,
      });
      if (!response.tokens) {
        throw new Error('토큰 없음');
      }
      const result = await completeLogin(response.tokens, response.member, postLoginDeps);
      dispatch({ type: 'SIGNED_UP', nickname: response.member?.nickname ?? '', discarded: result.discarded });
    } catch (cause) {
      if (isApiError(cause) && cause.code === SIGNUP_TICKET_INVALID) {
        dispatch({
          type: 'TICKET_INVALID',
          message: errorMessage(cause, '가입 시간이 지났어요. 다시 로그인해 주세요.'),
        });
        return;
      }
      setError(errorMessage(cause, '가입하지 못했어요. 다시 시도해 주세요.'));
    }
  };

  // A′: 로그인 고르기는 보던 화면 위 시트(어두운 깔개 + 손잡이), 약관부터는 화면을 덮는 시트
  return (
    <View style={styles.overlay}>
      {sheet ? <Pressable style={styles.backdrop} accessibilityLabel="닫기" onPress={cancel} /> : null}
      <SafeAreaView style={sheet ? styles.sheet : styles.page} edges={sheet ? ['bottom'] : ['top', 'bottom']}>
        {sheet ? (
          <View style={styles.handle} />
        ) : state.step === 'terms' ? (
          <View style={styles.pageHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="가입 그만두기"
              hitSlop={8}
              onPress={cancel}
              style={styles.back}
              testID="terms-back"
            >
              <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
            </Pressable>
            <AppText variant="heading">가입</AppText>
            <View style={styles.back} />
          </View>
        ) : null}
        <ScrollView
          style={sheet ? undefined : styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {state.step === 'provider' ? (
            <ProviderStep
              error={state.error ?? error}
              pendingKind={pendingKind}
              devEntryEnabled={devEntryEnabled}
              providerButtons={providerButtons}
              onProviderLogin={async (login) => {
                setError(null);
                try {
                  const response = await login(api);
                  // null = 이용자가 제공자 화면을 닫음. 오류 없이 시트에 머문다.
                  if (response) {
                    await handleLogin(response);
                  }
                } catch (cause) {
                  setError(errorMessage(cause, '로그인하지 못했어요. 다시 시도해 주세요.'));
                }
              }}
              onDevLogin={async (id) => {
                setError(null);
                try {
                  await handleLogin(await devLogin(api, id));
                } catch (cause) {
                  setError(errorMessage(cause, '로그인하지 못했어요. 다시 시도해 주세요.'));
                }
              }}
              onCancel={cancel}
            />
          ) : null}

          {state.step === 'terms' ? (
            IS_TOSS_MINIAPP && !canAgreeToTossTerms(state.terms) ? (
              <TossTermsPreview onClose={cancel} closeLabel="닫기" />
            ) : (
              <SignupTermsStep
                terms={state.terms}
                pendingKind={pendingKind}
                error={error}
                onSubmit={(agreed, sensitivity) => signUp(toAgreements(state.terms, agreed), sensitivity)}
              />
            )
          ) : null}

          {state.step === 'reagree' ? (
            <ReagreeStep
              terms={state.terms}
              onAgree={async (agreements) => {
                const profile = await reagreeTerms(api, agreements);
                termsStatus.update(profile.termsReagreementRequired, profile.termsToReagree);
                queryClient.setQueryData(queryKeys.me.profile(), profile);
                dispatch({ type: 'REAGREED' });
              }}
              onLater={() => dispatch({ type: 'LATER' })}
            />
          ) : null}

          {state.step === 'done' ? (
            <View style={styles.block} testID="signup-done">
              <AppText variant="display">가입했어요</AppText>
              <AppText>{`닉네임은 '${state.nickname}'이에요. 마이페이지에서 바꿀 수 있어요.`}</AppText>
              {discardedNotice(state.discarded) ? (
                <AppText tone="secondary">{discardedNotice(state.discarded)}</AppText>
              ) : null}
              <Button title="확인" onPress={() => dispatch({ type: 'ACK' })} testID="signup-ack" />
            </View>
          ) : null}

          {state.step === 'notice' ? (
            <View style={styles.block} testID="signup-notice">
              <AppText variant="heading">로그인했어요</AppText>
              <AppText tone="secondary">{discardedNotice(state.discarded)}</AppText>
              <Button title="확인" onPress={() => dispatch({ type: 'ACK' })} testID="signup-ack" />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** 가입을 부른 행동(보류 행동). 시트 안내와 가입 버튼 문구에 쓴다 */
function usePendingKind(): PendingKind | null {
  const [kind, setKind] = useState<PendingKind | null>(null);
  useEffect(() => {
    pendingActionStore
      .load()
      .then((action) => setKind(action?.kind ?? null))
      .catch(() => undefined);
  }, []);
  return kind;
}

/** 보류 행동 이름: [조사 붙은 꼴, 버튼에 쓰는 꼴] */
const PENDING_TEXT: Record<PendingKind, [string, string]> = {
  feelingRecord: ['체감 기록은', '체감 기록'],
  feedback: ['체감 답은', '체감 답'],
  fieldReport: ['현장 제보는', '현장 제보'],
  post: ['글은', '글'],
  comment: ['댓글은', '댓글'],
  like: ['좋아요는', '좋아요'],
};

type IconName = ComponentProps<typeof Ionicons>['name'];

/** 로그인 수단 브랜드 모양(제공자 이름이 키). 목록에 없는 제공자는 기본 버튼 */
const BRAND: Record<string, { background: string; text: string; border?: string; icon: IconName }> = {
  카카오: { background: colors.kakao, text: colors.kakaoText, icon: 'chatbubble' },
  구글: { background: colors.surface, text: colors.textPrimary, border: colors.border, icon: 'logo-google' },
  애플: { background: colors.apple, text: colors.onPrimary, icon: 'logo-apple' },
};

function ProviderButtonView({
  provider,
  onPress,
}: {
  provider: ProviderButton;
  onPress: (login: NonNullable<ProviderButton['login']>) => Promise<void>;
}) {
  const brand = BRAND[provider.key];
  const login = provider.login;
  if (!brand) {
    return login ? (
      <Button title={provider.title} testID={`provider-${provider.key}`} onPress={() => onPress(login)} />
    ) : (
      <Button title={provider.title} variant="secondary" disabled onPress={() => undefined} />
    );
  }
  // 아직 쓸 수 없는 로그인은 브랜드 모양만 흐리게 보이고 눌리지 않는다.
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !login }}
      disabled={!login}
      onPress={login ? () => onPress(login) : undefined}
      style={[
        styles.brand,
        { backgroundColor: brand.background, borderColor: brand.border ?? brand.background },
        !login && styles.brandOff,
      ]}
      testID={login ? `provider-${provider.key}` : undefined}
    >
      <Ionicons name={brand.icon} size={20} color={brand.text} />
      <AppText variant="button" style={{ color: brand.text }}>
        {provider.title}
      </AppText>
    </Pressable>
  );
}

function ProviderStep({
  error,
  pendingKind,
  devEntryEnabled,
  providerButtons,
  onProviderLogin,
  onDevLogin,
  onCancel,
}: {
  error: string | null;
  pendingKind: PendingKind | null;
  devEntryEnabled: boolean;
  providerButtons: ProviderButton[];
  onProviderLogin: (login: NonNullable<ProviderButton['login']>) => Promise<void>;
  onDevLogin: (id: string) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const [devId, setDevId] = useState('');
  return (
    <View style={styles.block}>
      <View style={styles.sheetHeader}>
        <AppText variant="title" style={styles.flex}>
          가입하고 바로 남겨요
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="가입 닫기"
          hitSlop={8}
          onPress={onCancel}
          style={styles.close}
          testID="signup-cancel"
        >
          <Ionicons name="close" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>
      <AppText tone="secondary">
        {pendingKind
          ? `방금 남기려던 ${PENDING_TEXT[pendingKind][0]} 가입하면 이어서 남길 수 있어요. 닉네임은 자동으로 정해져요.`
          : '가입하면 체감 기록·현장 제보·글을 남길 수 있어요. 닉네임은 자동으로 정해져요.'}
      </AppText>
      <View style={styles.providers}>
        {providerButtons.map((provider) => (
          <ProviderButtonView key={provider.key} provider={provider} onPress={onProviderLogin} />
        ))}
      </View>
      {error ? (
        <AppText tone="danger" accessibilityRole="alert" testID="signup-error">
          {error}
        </AppText>
      ) : null}
      {devEntryEnabled ? (
        <View style={styles.dev} testID="dev-login">
          <AppText variant="caption" tone="secondary">
            개발 빌드 전용
          </AppText>
          <TextInput
            testID="dev-login-id"
            value={devId}
            onChangeText={setDevId}
            placeholder="개발 로그인 ID (영문·숫자)"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          <Button
            title="개발 로그인"
            testID="dev-login-submit"
            disabled={devId.trim() === ''}
            onPress={() => onDevLogin(devId.trim())}
          />
        </View>
      ) : null}
      <AppText variant="caption" tone="secondary" style={styles.center}>
        가입 중에는 알림 권한을 묻지 않아요
      </AppText>
    </View>
  );
}

function Check({
  checked,
  label,
  onPress,
  testID,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={styles.checkRow}
      testID={testID}
    >
      <Ionicons
        name={checked ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={checked ? colors.primary : colors.textDisabled}
      />
      <AppText style={styles.flex}>{label}</AppText>
    </Pressable>
  );
}

function TermsList({
  terms,
  agreed,
  onToggle,
}: {
  terms: TermsResponse[];
  agreed: Set<string>;
  onToggle: (key: string) => void;
}) {
  return (
    <>
      {terms.map((item) => {
        const key = termsKey(item);
        const contentUrl = termsLink(item.contentUrl);
        return (
          <View key={key} style={styles.termRow}>
            <Check
              checked={agreed.has(key)}
              label={`${item.required ? '[필수]' : '[선택]'} ${item.title}`}
              onPress={() => onToggle(key)}
              testID={`terms-${item.kind}`}
            />
            {contentUrl ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => openExternalLink(contentUrl).catch(() => undefined)}
                style={styles.view}
              >
                <AppText tone="secondary">보기</AppText>
                <Ionicons name="chevron-forward" size={16} color={colors.textDisabled} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

function useAgreedSet() {
  const [agreed, setAgreed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setAgreed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  return { agreed, setAgreed, toggle };
}

function TermsStep({
  title,
  terms,
  submitTitle,
  onSubmit,
  secondary,
  error,
}: {
  title: string;
  terms: TermsResponse[];
  submitTitle: string;
  onSubmit: (agreed: Set<string>) => Promise<void>;
  secondary: { title: string; onPress: () => void | Promise<void> };
  error?: string | null;
}) {
  const { agreed, setAgreed, toggle } = useAgreedSet();
  const all = terms.length > 0 && terms.every((item) => agreed.has(termsKey(item)));
  return (
    <View style={styles.block} testID="signup-terms">
      <AppText variant="display">{title}</AppText>
      <View style={styles.group}>
        <Check
          checked={all}
          label="전체 동의"
          onPress={() => setAgreed(all ? new Set() : new Set(terms.map(termsKey)))}
          testID="terms-all"
        />
        <View style={styles.separator} />
        <TermsList terms={terms} agreed={agreed} onToggle={toggle} />
      </View>
      {error ? (
        <AppText tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      <Button
        title={submitTitle}
        testID="terms-submit"
        disabled={!allRequiredAgreed(terms, agreed)}
        onPress={() => onSubmit(agreed)}
      />
      <Button title={secondary.title} variant="secondary" onPress={secondary.onPress} testID="terms-secondary" />
    </View>
  );
}

/** 가입 2: 약관 동의와 민감도를 한 화면에서 받고 바로 가입한다 */
function SignupTermsStep({
  terms,
  pendingKind,
  error,
  onSubmit,
}: {
  terms: TermsResponse[];
  pendingKind: PendingKind | null;
  error: string | null;
  onSubmit: (agreed: Set<string>, sensitivity: TemperatureSensitivity) => Promise<void>;
}) {
  const { agreed, setAgreed, toggle } = useAgreedSet();
  const all = terms.length > 0 && terms.every((item) => agreed.has(termsKey(item)));
  const [selected, setSelected] = useState<TemperatureSensitivity>('NORMAL');
  const touched = useRef(false);
  // 홈에서 고른 기기 민감도가 있으면 미리 선택한다(§6.2 신규 가입).
  useEffect(() => {
    generalStore
      .get('guestTemperatureSensitivity')
      .then((value) => {
        if (value && !touched.current) {
          setSelected(value);
        }
      })
      .catch(() => undefined);
  }, []);
  // 원클릭 가입: 버튼 하나가 필수 약관 동의를 겸한다. 선택 약관은 체크한 것만 보낸다
  const submit = () => onSubmit(new Set([...agreed, ...terms.filter((item) => item.required).map(termsKey)]), selected);
  return (
    <View style={styles.block} testID="signup-terms">
      <AppText variant="display">거의 다 됐어요</AppText>
      <AppText variant="caption" tone="secondary" style={styles.label}>
        약관 동의
      </AppText>
      <View style={styles.group}>
        <Check
          checked={all}
          label="전체 동의"
          onPress={() => setAgreed(all ? new Set() : new Set(terms.map(termsKey)))}
          testID="terms-all"
        />
        <View style={styles.separator} />
        <TermsList terms={terms} agreed={agreed} onToggle={toggle} />
      </View>
      <AppText variant="caption" tone="secondary" style={styles.label}>
        나는 어느 쪽인가요?
      </AppText>
      <View style={[styles.group, styles.groupPadded]} testID="signup-sensitivity">
        <View style={styles.segment}>
          {SENSITIVITY_ORDER.map((value) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected: selected === value }}
              onPress={() => {
                touched.current = true;
                setSelected(value);
              }}
              style={[styles.choice, selected === value && styles.choiceSelected]}
              testID={`sensitivity-${value}`}
            >
              <AppText
                variant="caption"
                tone={selected === value ? 'primary' : 'secondary'}
                style={selected === value && styles.choiceSelectedText}
              >
                {SENSITIVITY_LABEL[value]}
              </AppText>
            </Pressable>
          ))}
        </View>
        <AppText variant="caption" tone="secondary">
          홈의 &quot;나 같은 사람&quot;과 옷차림이 이 기준으로 보여요. 마이에서 바꿀 수 있어요.
        </AppText>
      </View>
      {error ? (
        <AppText tone="danger" accessibilityRole="alert" testID="signup-error">
          {error}
        </AppText>
      ) : null}
      <Button
        title={pendingKind ? `모두 동의하고 ${PENDING_TEXT[pendingKind][1]} 남기기` : '모두 동의하고 시작하기'}
        testID="signup-submit"
        onPress={submit}
      />
      <AppText variant="caption" tone="secondary" style={styles.center}>
        누르면 만 14세 이상이라고 확인하고 필수 약관에 모두 동의해요. 내용은 위의 ‘보기’에서 확인할 수 있어요
      </AppText>
    </View>
  );
}

function ReagreeStep({
  terms: initialTerms,
  onAgree,
  onLater,
}: {
  terms: TermsResponse[];
  onAgree: (agreements: AgreementInput[]) => Promise<void>;
  onLater: () => void;
}) {
  const [terms, setTerms] = useState(initialTerms);
  const [error, setError] = useState<string | null>(null);
  // 쓰기 오류로만 재동의를 알게 됐으면 바뀐 약관 목록을 회원 프로필에서 읽는다.
  useEffect(() => {
    if (initialTerms.length > 0) {
      return;
    }
    getMyProfile(api)
      .then((profile) => {
        termsStatus.update(profile.termsReagreementRequired, profile.termsToReagree);
        setTerms(profile.termsToReagree);
      })
      .catch((cause) => setError(errorMessage(cause, '바뀐 약관을 불러오지 못했어요.')));
  }, [initialTerms]);

  if (IS_TOSS_MINIAPP && !canAgreeToTossTerms(terms)) {
    return <TossTermsPreview onClose={onLater} closeLabel="나중에" />;
  }

  return (
    <TermsStep
      title="약관이 바뀌었어요"
      terms={terms}
      submitTitle="동의하기"
      error={error}
      onSubmit={async (agreed) => {
        setError(null);
        try {
          await onAgree(toAgreements(terms, agreed));
        } catch (cause) {
          setError(errorMessage(cause, '동의를 저장하지 못했어요. 다시 시도해 주세요.'));
        }
      }}
      secondary={{ title: '나중에', onPress: onLater }}
    />
  );
}

function TossTermsPreview({ onClose, closeLabel }: { onClose: () => void | Promise<void>; closeLabel: string }) {
  return (
    <View style={styles.block} testID="toss-terms-preview">
      <AppText variant="display">토스용 약관을 확인해 주세요</AppText>
      <AppText tone="secondary">3판 문서를 먼저 볼 수 있어요. 동의는 새 약관이 적용된 뒤에 할 수 있어요.</AppText>
      <Button
        title="이용약관 3판 보기"
        variant="secondary"
        onPress={() => openExternalLink(TOSS_TERMS_V3.SERVICE).catch(() => undefined)}
      />
      <Button
        title="개인정보 처리방침 3판 보기"
        variant="secondary"
        onPress={() => openExternalLink(TOSS_TERMS_V3.PRIVACY).catch(() => undefined)}
      />
      <Button title={closeLabel} variant="secondary" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
  // A′ 시트: 회색 바탕, 위 모서리 28
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
  },
  page: { flex: 1, backgroundColor: colors.background },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    marginTop: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.textDisabled,
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    minHeight: 52,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, paddingTop: spacing.md },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  close: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  providers: { gap: spacing.sm, marginTop: spacing.sm },
  // 브랜드 로그인 버튼: 다른 버튼과 같은 54 · 16
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 54,
    borderRadius: radii.button,
    borderWidth: 1,
  },
  brandOff: { opacity: 0.45 },
  center: { textAlign: 'center' },
  label: { fontWeight: '700', paddingHorizontal: spacing.sm, marginTop: spacing.sm },
  groupPadded: { paddingVertical: spacing.lg, gap: spacing.md },
  block: { gap: spacing.md },
  dev: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    color: colors.textPrimary,
  },
  // A′: 약관은 흰 묶음 판 안에 줄로
  group: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  separator: { height: 1, backgroundColor: colors.border, marginLeft: spacing.xxl + spacing.xs },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1, minHeight: 52 },
  termRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  view: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  flex: { flex: 1 },
  // A′ 세그먼트: 회색 판 안에서 고른 칸만 흰 바탕
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  choice: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
  },
  choiceSelected: { backgroundColor: colors.surface, ...shadows.card },
  choiceSelectedText: { fontWeight: '700' },
});
