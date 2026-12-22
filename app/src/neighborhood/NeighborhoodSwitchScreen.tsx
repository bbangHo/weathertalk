// SCR-02 동네 전환 시트 / 관심 동네 관리 (07 SCR-02, §2 규칙 3, §4 규칙 2, §6.1)
// 회원은 서버 관심 동네, 비회원은 기기 저장. 저장 실패 시 목록을 되돌리고 알린다.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { api } from '@/api';
import { AppText, Button, SectionState } from '@/components/ui';
import { codePointLength } from '@/community/format';
import { getAppParams } from '@/config/appParams';
import { getLocationPermission, requestLocationPermission } from '@/location/deviceLocation';
import { confirmNeighborhood } from '@/location/confirmNeighborhood';
import { LocationPreprompt } from '@/location/LocationPreprompt';
import { adoptNeighborhood, judgeCurrentNeighborhood } from '@/location/judgeCurrentNeighborhood';
import { canOfferLocationPreprompt, clearLocationDeclined, recordLocationDeclined } from '@/location/prepromptHistory';
import { routes } from '@/navigation/routes';
import { sessionStore } from '@/session/sessionStore';
import { colors, radii, shadows, spacing } from '@/theme';

import type { LocationPermission } from '@/entry/entryDecision';

import { useInterestNeighborhoods, useNeighborhoodDetail } from './hooks';
import { type NeighborhoodSummary, normalizeAlias } from './types';
import { useViewingState, viewingStore } from './viewingStore';

export type NeighborhoodSwitchMode = 'switch' | 'manage';

function close() {
  if (router.canGoBack()) {
    router.back();
  }
}

export function NeighborhoodSwitchScreen({ mode = 'switch' }: { mode?: NeighborhoodSwitchMode }) {
  const viewing = useViewingState();
  const interests = useInterestNeighborhoods();
  const [editing, setEditing] = useState(mode === 'manage');
  const [error, setError] = useState<string | null>(null);

  const list = interests.query.data ?? [];
  const full = list.length >= interests.max;
  const interestIds = list.map((item) => item.id);
  const viewingId = viewing.viewingNeighborhoodId;
  const viewingIsSearched =
    viewingId !== null && viewingId !== viewing.current?.neighborhoodId && !interestIds.includes(viewingId);

  const choose = async (neighborhoodId: string) => {
    await viewingStore.setViewing(neighborhoodId);
    if (mode === 'switch') {
      close();
    }
  };

  const run = async (action: () => Promise<{ ok: boolean; message?: string }>) => {
    setError(null);
    const result = await action();
    if (!result.ok) {
      setError(result.message ?? '저장하지 못했어요.');
    }
  };

  const [dragging, setDragging] = useState(false);
  const [renaming, setRenaming] = useState<NeighborhoodSummary | null>(null);

  // A′: 시트 제목(전환) · 현재 동네 · 관심 동네 묶음(끌어서 순서, 왼쪽으로 밀어 지우기) · 동네 추가
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} scrollEnabled={!dragging}>
      {mode === 'switch' ? <View style={styles.grabber} /> : null}
      {mode === 'switch' ? (
        <View style={styles.titleRow}>
          <AppText variant="title" style={styles.flex}>
            어느 동네를 볼까요?
          </AppText>
          {list.length > 0 ? <EditToggle editing={editing} onPress={() => setEditing((v) => !v)} /> : null}
        </View>
      ) : null}

      <AppText variant="caption" tone="secondary" style={styles.sectionTitle}>
        현재 동네
      </AppText>
      <CurrentNeighborhoodRow
        selectable={mode === 'switch'}
        isViewing={viewingId !== null && viewingId === viewing.current?.neighborhoodId}
        onChoose={choose}
      />

      {viewingIsSearched && mode === 'switch' ? <SearchedViewingRow neighborhoodId={viewingId} /> : null}

      <View style={styles.sectionHeader}>
        <AppText variant="caption" tone="secondary" style={styles.sectionTitle}>
          {mode === 'manage' ? `관심 동네 ${list.length} / ${interests.max}` : `관심 동네 ${list.length}`}
        </AppText>
        {mode === 'manage' && list.length > 0 ? (
          <EditToggle editing={editing} onPress={() => setEditing((v) => !v)} />
        ) : null}
      </View>

      {error ? (
        <AppText tone="danger" accessibilityRole="alert" testID="interest-error">
          {error}
        </AppText>
      ) : null}

      {interests.query.isError ? (
        <SectionState
          status="failed"
          failedMessage="관심 동네를 불러오지 못했어요"
          onRetry={() => interests.query.refetch()}
        />
      ) : interests.query.isPending ? null : list.length === 0 ? (
        <SectionState
          status="empty"
          icon="location-outline"
          emptyMessage="자주 보는 동네를 추가해 보세요"
          emptyAction={
            <Button title="동네 추가" onPress={() => router.push(routes.neighborhoodSearch())} testID="interest-add" />
          }
        />
      ) : (
        <View style={styles.group}>
          {list.map((item, index) => (
            <InterestRow
              key={item.id}
              neighborhood={item}
              index={index}
              count={list.length}
              isViewing={item.id === viewingId}
              editing={editing}
              selectable={mode === 'switch'}
              onChoose={() => choose(item.id)}
              onRemove={() => run(() => interests.actions.remove(item.id))}
              onMove={(delta) => run(() => interests.actions.move(item.id, delta))}
              onRename={() => setRenaming(item)}
              onDragging={setDragging}
            />
          ))}
        </View>
      )}
      {editing && list.length > 0 ? (
        <AppText variant="caption" tone="secondary" style={styles.sectionTitle}>
          끌어서 순서를 바꿔요. 왼쪽으로 밀면 지울 수 있어요.
        </AppText>
      ) : null}

      {interests.query.data?.length === 0 ? null : (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: full || interests.query.isError }}
        disabled={full || interests.query.isError}
        onPress={() => router.push(routes.neighborhoodSearch())}
        style={({ pressed }) => [
          styles.add,
          (full || interests.query.isError) && styles.addOff,
          pressed && styles.addPressed,
        ]}
        testID="interest-add"
      >
        <Ionicons name="add" size={20} color={colors.primaryText} />
        <AppText variant="button" style={styles.addText}>
          동네 추가
        </AppText>
      </Pressable>
      )}
      {renaming ? (
        <AliasSheet
          neighborhood={renaming}
          onClose={() => setRenaming(null)}
          onSave={async (alias) => {
            setRenaming(null);
            await run(() => interests.actions.rename(renaming.id, alias));
          }}
        />
      ) : null}
      {full ? (
        <AppText variant="caption" tone="secondary" testID="interest-full">
          {`관심 동네는 ${interests.max}개까지 추가할 수 있어요. 다른 동네를 지우면 추가할 수 있어요.`}
        </AppText>
      ) : null}
    </ScrollView>
  );
}

function EditToggle({ editing, onPress }: { editing: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={8} onPress={onPress} testID="interest-edit-toggle">
      <AppText variant="button" style={styles.editText}>
        {editing ? '완료' : '편집'}
      </AppText>
    </Pressable>
  );
}

function CurrentNeighborhoodRow({
  selectable,
  isViewing,
  onChoose,
}: {
  selectable: boolean;
  isViewing: boolean;
  onChoose: (id: string) => void;
}) {
  const viewing = useViewingState();
  const [permission, setPermission] = useState<LocationPermission | null>(null);
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [preprompt, setPreprompt] = useState(false);
  const [suggest, setSuggest] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const currentId = viewing.current?.neighborhoodId ?? null;
  const detail = useNeighborhoodDetail(permission === 'granted' ? currentId : null);

  useEffect(() => {
    let alive = true;
    Promise.all([getLocationPermission(), canOfferLocationPreprompt()])
      .then(([result, offer]) => {
        if (!alive) {
          return;
        }
        setPermission(result.permission);
        setCanAskAgain(result.canAskAgain);
        setSuggest(result.permission !== 'granted' && offer);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const judge = async () => {
    setMessage(null);
    const result = await judgeCurrentNeighborhood();
    if (result.status !== 'resolved') {
      setMessage('현재 동네를 찾지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    // 판정은 기기 안에서 끝났다. 확인한 뒤에만 현재·보는 동네를 바꾸고, 회원이면 동네 ID로 서버도 맞춘다(ADR 0009).
    const { id, eupmyeondongName } = result.neighborhood;
    if (
      !(await confirmNeighborhood(`지금 위치는 ${eupmyeondongName}이에요`, '이 동네로 할까요?', '이 동네로 할게요'))
    ) {
      return;
    }
    const member = sessionStore.getState().status === 'member' ? { api } : null;
    await adoptNeighborhood(viewingStore, id, member).catch(() =>
      setMessage('현재 동네를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'),
    );
  };

  const enable = async () => {
    setPreprompt(false);
    const result = await requestLocationPermission();
    setPermission(result.permission);
    setCanAskAgain(result.canAskAgain);
    if (result.permission === 'granted') {
      await clearLocationDeclined().catch(() => undefined);
      await judge();
    } else {
      await recordLocationDeclined().catch(() => undefined);
      setMessage(result.canAskAgain ? '위치를 켜지 않았어요.' : '설정에서 위치 권한을 켜 주세요.');
    }
  };

  const decline = async () => {
    setPreprompt(false);
    setSuggest(false);
    await recordLocationDeclined().catch(() => undefined);
  };

  if (permission === null) {
    return null;
  }

  if (permission !== 'granted') {
    return (
      <View style={styles.row} testID="current-row-off">
        <View style={styles.rowText}>
          <AppText>위치 사용 안 함</AppText>
          {suggest ? (
            <AppText variant="caption" tone="secondary">
              위치를 켜면 지금 있는 동네 날씨를 바로 볼 수 있어요.
            </AppText>
          ) : null}
        </View>
        {preprompt ? (
          <LocationPreprompt onAccept={enable} onDecline={decline} />
        ) : canAskAgain ? (
          <Button title="켜기" variant="secondary" onPress={() => setPreprompt(true)} testID="location-enable" />
        ) : (
          <Button title="설정 열기" variant="secondary" onPress={() => Linking.openSettings()} />
        )}
        {message ? (
          <AppText variant="caption" tone="danger">
            {message}
          </AppText>
        ) : null}
      </View>
    );
  }

  const name = detail.data?.eupmyeondongName;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !selectable || currentId === null, selected: isViewing }}
      disabled={!selectable || currentId === null}
      onPress={() => currentId && onChoose(currentId)}
      style={[styles.row, isViewing && styles.rowViewing]}
      testID="current-row"
    >
      <View style={styles.head}>
        <View style={[styles.iconTile, styles.iconTileAccent]}>
          <Ionicons name="navigate" size={20} color={colors.primary} />
        </View>
        <View style={styles.rowText}>
          <AppText variant="button">{currentId === null ? '아직 찾지 못했어요' : (name ?? '불러오는 중')}</AppText>
          {detail.data ? (
            <AppText variant="caption" style={isViewing && styles.viewingText} tone="secondary">
              {`${detail.data.sidoName} ${detail.data.sigunguName}${isViewing ? ' · 지금 보는 중' : ''}`}
            </AppText>
          ) : null}
          {message ? (
            <AppText variant="caption" tone="danger">
              {message}
            </AppText>
          ) : null}
        </View>
        {isViewing ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : null}
      </View>
      {currentId === null ? <Button title="다시 찾기" variant="secondary" onPress={judge} /> : null}
    </Pressable>
  );
}

function SearchedViewingRow({ neighborhoodId }: { neighborhoodId: string }) {
  const detail = useNeighborhoodDetail(neighborhoodId);
  return (
    <View style={[styles.row, styles.rowViewing]} testID="searched-row">
      <View style={styles.rowText}>
        <AppText variant="caption" tone="secondary">
          둘러보는 동네 (보기 전용)
        </AppText>
        <AppText variant="button">{detail.data?.eupmyeondongName ?? '불러오는 중'}</AppText>
        <AppText variant="caption" tone="primary">
          보는 중
        </AppText>
      </View>
    </View>
  );
}

/** 별칭 입력 시트: 앞뒤 공백은 저장할 때 지우고, 비우면 별칭을 없앤다. 글자 수는 바로 보여 준다 */
function AliasSheet({
  neighborhood,
  onClose,
  onSave,
}: {
  neighborhood: NeighborhoodSummary;
  onClose: () => void;
  onSave: (alias: string | null) => Promise<void>;
}) {
  const [text, setText] = useState(neighborhood.alias ?? '');
  const max = getAppParams().interestAliasMaxLength;
  const length = codePointLength(text.trim());
  const tooLong = length > max;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.scrim} accessibilityLabel="닫기" onPress={onClose} />
        <View style={styles.sheet} testID="alias-sheet">
          <View style={styles.titleRow}>
            <AppText variant="title" style={styles.flex}>
              별칭
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="별칭 닫기"
              hitSlop={8}
              onPress={onClose}
              style={styles.close}
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          <AppText variant="caption" tone="secondary">
            {`${neighborhood.fullName}에 붙일 이름이에요. 비우면 별칭이 없어져요.`}
          </AppText>
          <View style={styles.aliasBox}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="예: 회사, 부모님 댁"
              placeholderTextColor={colors.textDisabled}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => (tooLong ? undefined : onSave(normalizeAlias(text)))}
              accessibilityLabel="별칭"
              style={styles.aliasInput}
              testID="alias-input"
            />
            <AppText variant="caption" tone={tooLong ? 'danger' : 'secondary'}>{`${length}/${max}`}</AppText>
          </View>
          {tooLong ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {`별칭은 ${max}자까지 쓸 수 있어요.`}
            </AppText>
          ) : null}
          <Button title="저장" disabled={tooLong} onPress={() => onSave(normalizeAlias(text))} testID="alias-save" />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** 왼쪽으로 밀었을 때 드러나는 삭제 칸 너비 */
const DELETE_WIDTH = 88;
const REVEAL = { inputRange: [-DELETE_WIDTH, -1, 0], outputRange: [1, 1, 0] };

function InterestRow(props: {
  neighborhood: NeighborhoodSummary;
  index: number;
  count: number;
  isViewing: boolean;
  editing: boolean;
  selectable: boolean;
  onChoose: () => void;
  onRemove: () => Promise<unknown>;
  onMove: (delta: number) => Promise<unknown>;
  /** 편집 중 줄을 누르면 별칭 바꾸기 */
  onRename: () => void;
  onDragging: (dragging: boolean) => void;
}) {
  const { neighborhood, index, count, isViewing, editing, selectable } = props;
  const height = useRef(64);
  const [dragY] = useState(() => new Animated.Value(0));
  const [swipeX] = useState(() => new Animated.Value(0));
  const [lifted, setLifted] = useState(false);
  // 손 동작 처리기는 한 번 만들고, 그 안에서 최신 줄 정보(순서·개수·콜백)를 읽는다
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  // 편집을 끄면 밀어 둔 줄을 닫는다
  useEffect(() => {
    if (!editing) {
      swipeX.setValue(0);
    }
  }, [editing, swipeX]);

  // 손잡이(≡)를 위아래로 끌면 놓은 자리로 옮긴다. 웹은 마우스로 같은 동작을 한다.
  const drag = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- ref는 손 동작이 일어날 때만 읽는다(렌더 중에 읽지 않음)
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          setLifted(true);
          latest.current.onDragging(true);
        },
        onPanResponderMove: (_event, gesture) => dragY.setValue(gesture.dy),
        onPanResponderRelease: (_event, gesture) => {
          const { index: from, count: total } = latest.current;
          const delta = Math.max(-from, Math.min(total - 1 - from, Math.round(gesture.dy / height.current)));
          dragY.setValue(0);
          setLifted(false);
          latest.current.onDragging(false);
          if (delta !== 0) {
            latest.current.onMove(delta);
          }
        },
        onPanResponderTerminate: () => {
          dragY.setValue(0);
          setLifted(false);
          latest.current.onDragging(false);
        },
      }),
    [dragY],
  );

  // 줄을 왼쪽으로 밀면 삭제 칸이 드러난다(절반 넘게 밀면 열린 채로 멈춘다).
  const swipe = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- ref는 손 동작이 일어날 때만 읽는다(렌더 중에 읽지 않음)
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          latest.current.editing && Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderMove: (_event, gesture) => swipeX.setValue(Math.max(-DELETE_WIDTH, Math.min(0, gesture.dx))),
        onPanResponderRelease: (_event, gesture) => {
          Animated.spring(swipeX, {
            toValue: gesture.dx < -DELETE_WIDTH / 2 ? -DELETE_WIDTH : 0,
            useNativeDriver: false,
          }).start();
        },
      }),
    [swipeX],
  );

  // 시안: 동네 이름은 크게, 별칭은 시·구 뒤 작은 줄에("서울특별시 강남구 · 회사")
  const label = (
    <>
      <AppText variant="button">{neighborhood.eupmyeondongName}</AppText>
      <AppText variant="caption" tone="secondary">
        {`${neighborhood.sidoName} ${neighborhood.sigunguName}${neighborhood.alias ? ` · ${neighborhood.alias}` : ''}`}
      </AppText>
      {isViewing ? (
        <AppText variant="caption" style={styles.viewingText}>
          보는 중
        </AppText>
      ) : null}
    </>
  );

  const body = (
    <View style={styles.head}>
      <View style={[styles.iconTile, styles.iconTileAccent]}>
        <Ionicons name="location" size={20} color={colors.primary} />
      </View>
      {/* 편집 중에만 눌러 별칭을 바꾼다. 평소에는 줄 전체가 동네 고르기 버튼이라 버튼을 겹치지 않는다 */}
      {editing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${neighborhood.eupmyeondongName} 별칭 바꾸기`}
          onPress={props.onRename}
          style={styles.rowText}
          testID={`interest-rename-${neighborhood.id}`}
        >
          {label}
        </Pressable>
      ) : (
        <View style={styles.rowText}>{label}</View>
      )}
      {editing ? (
        <View
          {...drag.panHandlers}
          accessibilityLabel="끌어서 순서 바꾸기"
          style={styles.handle}
          testID={`interest-handle-${neighborhood.id}`}
        >
          <Ionicons name="reorder-three" size={24} color={colors.textDisabled} />
        </View>
      ) : isViewing ? (
        <Ionicons name="checkmark" size={22} color={colors.primary} />
      ) : null}
    </View>
  );

  return (
    <Animated.View
      onLayout={(event) => (height.current = event.nativeEvent.layout.height)}
      style={[
        styles.interest,
        index > 0 && styles.interestDivider,
        lifted && styles.lifted,
        { transform: [{ translateY: dragY }] },
      ]}
    >
      {editing ? (
        // 밀기 전에는 숨겨 둥근 모서리 틈으로 빨강이 비치지 않게 한다
        <Animated.View style={[styles.delete, { opacity: swipeX.interpolate(REVEAL) }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${neighborhood.eupmyeondongName} 지우기`}
            onPress={() => props.onRemove()}
            style={styles.deleteButton}
            testID={`interest-remove-${neighborhood.id}`}
          >
            <AppText variant="button" tone="onPrimary">
              삭제
            </AppText>
          </Pressable>
        </Animated.View>
      ) : null}
      {editing ? (
        // 화면 읽기·키보드: 끌기 대신 위로·아래로·지우기 동작으로 같은 일을 한다
        <Animated.View
          {...swipe.panHandlers}
          accessible
          accessibilityLabel={neighborhood.eupmyeondongName}
          accessibilityActions={[
            ...(index > 0 ? [{ name: 'moveUp', label: '위로' }] : []),
            ...(index < count - 1 ? [{ name: 'moveDown', label: '아래로' }] : []),
            { name: 'rename', label: '별칭 바꾸기' },
            { name: 'delete', label: '지우기' },
          ]}
          onAccessibilityAction={(event) => {
            const action = event.nativeEvent.actionName;
            if (action === 'rename') {
              props.onRename();
            } else if (action === 'delete') {
              props.onRemove();
            } else {
              props.onMove(action === 'moveUp' ? -1 : 1);
            }
          }}
          style={[styles.interestBody, { transform: [{ translateX: swipeX }] }]}
          testID={`interest-row-${neighborhood.id}`}
        >
          {body}
        </Animated.View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !selectable, selected: isViewing }}
          disabled={!selectable}
          onPress={props.onChoose}
          style={styles.interestBody}
          testID={`interest-row-${neighborhood.id}`}
        >
          {body}
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  sectionTitle: { fontWeight: '700', paddingHorizontal: spacing.sm },
  // A′: 흰 판 줄, 왼쪽 아이콘 칸, 보는 동네는 오른쪽 체크
  row: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  rowViewing: {},
  flex: { flex: 1 },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: radii.pill, backgroundColor: colors.textDisabled },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  editText: { color: colors.primaryText },
  // 관심 동네 묶음: 흰 판 하나에 줄을 잇고, 구분선은 아이콘 오른쪽부터
  group: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  interest: { backgroundColor: colors.surface },
  interestDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  interestBody: { backgroundColor: colors.surface, padding: spacing.lg },
  lifted: { zIndex: 1, ...shadows.tabBar },
  handle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  delete: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: DELETE_WIDTH,
    backgroundColor: colors.danger,
  },
  deleteButton: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 54,
    borderRadius: radii.button,
    backgroundColor: colors.primarySoft,
  },
  addOff: { opacity: 0.45 },
  addPressed: { opacity: 0.7 },
  addText: { color: colors.primaryText },
  // 별칭 시트: 회색 시트 위 흰 입력칸
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  aliasBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
  },
  aliasInput: { flex: 1, paddingVertical: spacing.md, fontSize: 16, color: colors.textPrimary },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  iconTileAccent: { backgroundColor: colors.primarySoft },
  rowText: { flex: 1, gap: 2 },
  viewingText: { color: colors.primaryText },
  editButtons: { flexDirection: 'row', gap: spacing.sm },
});
