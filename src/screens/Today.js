import React, { useMemo, useState } from 'react';
import { ScrollView, View, Text, TouchableOpacity, Modal, Alert } from 'react-native';
import { useStore, newId } from '../store';
import { Card, H, Sub, Btn, Ring, MacroBar, Chip, Field } from '../components/ui';
import { C, MEALS, guessMeal } from '../theme';
import { sumEntries, todayKey, addDays, keyToDate, macrosFromPer100, streak } from '../nutrition';
import { BOOSTERS, foodById } from '../foods';
import { burnedOn } from '../workout';
import { planStatus, consequence, MEAL_SHARE, dayInfo } from '../plan';
import { KScroll, Input, KeyboardSafe } from '../components/keyboard';

function dateLabel(key) {
  const t = todayKey();
  if (key === t) return 'Today';
  if (key === addDays(t, -1)) return 'Yesterday';
  return keyToDate(key).toDateString().slice(0, 10);
}

export default function TodayScreen({ date, setDate, targets: baseTargets, openAdd }) {
  const store = useStore();
  const ws = store.settings.workout || {};
  const burned = burnedOn(store.workouts || [], date);
  const workedOut = (store.workouts || []).some((w) => w.date === date);
  const plan = useMemo(() => planStatus(store, baseTargets.kcal), [store.logs, store.dayStatus, store.skippedMeals, store.workouts, store.settings, baseTargets.kcal]);
  const isToday = date === todayKey();
  const extra = isToday ? plan.extraToday : 0;
  const bump = (ws.addBurn ? burned : 0) + extra;
  const targets = bump ? { ...baseTargets, kcal: baseTargets.kcal + bump, carbs: baseTargets.carbs + Math.round(bump / 4) } : baseTargets;
  const skipped = (store.skippedMeals || {})[date] || [];
  const status = (store.dayStatus || {})[date];
  const isPast = date < todayKey();
  const isWorkoutDay = ws.setupDone && (ws.days || []).includes(keyToDate(date).getDay());
  const entries = store.logs[date] || [];
  const total = sumEntries(entries);
  const left = targets.kcal - total.kcal;
  const proteinLeft = targets.protein - total.protein;
  const [edit, setEdit] = useState(null);
  const [grams, setGrams] = useState('');

  const recents = useMemo(() => {
    const seen = new Map();
    const keys = Object.keys(store.logs).sort().reverse().slice(0, 14);
    for (const k of keys) {
      for (const e of [...store.logs[k]].reverse()) {
        if (!seen.has(e.name) && e.per100) seen.set(e.name, e);
        if (seen.size >= 10) break;
      }
    }
    return [...seen.values()];
  }, [store.logs]);

  const relog = (e) => {
    store.addEntries(date, [
      { ...e, id: newId(), meal: guessMeal(), time: Date.now() },
    ]);
  };

  const addBooster = (b) => {
    const f = foodById(b.id);
    if (!f) return;
    store.addEntries(date, [
      { id: newId(), name: f.name, grams: b.grams, per100: f.per100, ...macrosFromPer100(f.per100, b.grams), meal: 'Snacks', source: 'db', time: Date.now() },
    ]);
  };

  const openEdit = (e) => {
    setEdit(e);
    setGrams(String(e.grams));
  };

  const saveEdit = () => {
    const g = Number(grams);
    if (!g || !edit.per100) return setEdit(null);
    store.updateEntry(date, edit.id, { grams: g, ...macrosFromPer100(edit.per100, g) });
    setEdit(null);
  };

  const toggleSkip = (meal) => {
    const was = skipped.includes(meal);
    store.toggleSkipped(date, meal);
    if (was) return;
    const c = consequence(baseTargets.kcal * MEAL_SHARE[meal], store);
    Alert.alert(
      `${meal} skipped`,
      `That's about −${c.kcal} kcal → ${c.grams} g of gain you won't get (~${c.days} day of progress) unless you make it up.\n\n` +
        (plan.catchUp.on
          ? `Catch-up is on: it gets added to your next days (max +${plan.catchUp.cap}/day, about ${c.catchDays} day${c.catchDays > 1 ? 's' : ''}).`
          : 'Catch-up is off (Settings), so this is simply lost.') +
        (meal === 'Breakfast' ? '\n\nTip: a gainer shake or pandesal + peanut butter takes 2 minutes.' : '')
    );
  };

  const markFasted = () => {
    const c = consequence(baseTargets.kcal, store);
    Alert.alert(
      'Mark as a day without eating?',
      `−${c.kcal} kcal: about ${c.grams} g of gain and ~${c.days} days of progress.\n\nThe scale may drop 0.5–1.5 kg tomorrow — mostly water and stored carbs, not real loss. It comes back after 1–2 days of normal eating.` +
        (plan.catchUp.on ? `\n\nCatch-up will spread it over ~${c.catchDays} days (max +${plan.catchUp.cap}/day).` : ''),
      [
        { text: 'Cancel' },
        { text: 'Yes, I didn\u2019t eat', style: 'destructive', onPress: () => store.setDayStatus(date, 'fasted') },
      ]
    );
  };

  const st = streak(store.logs);
  const suggestions = BOOSTERS.map((b) => {
    const f = foodById(b.id);
    return { ...b, kcal: Math.round((f.per100.kcal * b.grams) / 100) };
  })
    .filter((b) => b.kcal <= left + 150)
    .sort((a, b) => b.kcal - a.kcal)
    .slice(0, 4);

  return (
    <KScroll style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <TouchableOpacity onPress={() => setDate(addDays(date, -1))} style={{ padding: 8 }}>
          <Text style={{ color: C.text, fontSize: 22 }}>‹</Text>
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ color: C.text, fontSize: 20, fontWeight: '800' }}>{dateLabel(date)}</Text>
          {st > 0 ? <Text style={{ color: C.carbs, fontSize: 12 }}>🔥 {st}-day logging streak</Text> : null}
        </View>
        <TouchableOpacity
          disabled={date >= todayKey()}
          onPress={() => setDate(addDays(date, 1))}
          style={{ padding: 8, opacity: date >= todayKey() ? 0.3 : 1 }}
        >
          <Text style={{ color: C.text, fontSize: 22 }}>›</Text>
        </TouchableOpacity>
      </View>

      {isToday && plan.pending.length ? <PendingCheck d={plan.pending[0]} store={store} setDate={setDate} /> : null}

      {status === 'fasted' ? (
        <Card style={{ borderColor: C.danger }}>
          <H>No eating marked for this day</H>
          <Sub>Counted as 0 kcal in your plan.</Sub>
          <Btn small kind="secondary" title="Undo" style={{ marginTop: 8 }} onPress={() => store.setDayStatus(date, null)} />
        </Card>
      ) : null}

      <Card style={{ alignItems: 'center' }}>
        <Ring value={total.kcal} target={targets.kcal} />
        {extra > 0 ? (
          <Text style={{ color: C.carbs, fontSize: 12, marginTop: 6, textAlign: 'center' }}>
            Includes +{extra} catch-up · {plan.debt} kcal missed in the last 7 days
          </Text>
        ) : null}
        {workedOut ? (
          <Text style={{ color: C.protein, fontSize: 12, marginTop: 6 }}>
            🏋 Trained today · ~{burned} kcal burned{ws.addBurn ? ' (added to target)' : ''}
          </Text>
        ) : isWorkoutDay && date === todayKey() ? (
          <Text style={{ color: C.carbs, fontSize: 12, marginTop: 6 }}>🏋 Workout day — check the Workout tab</Text>
        ) : null}
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <MacroBar label="Protein" value={total.protein} target={targets.protein} color={C.protein} />
          <MacroBar label="Carbs" value={total.carbs} target={targets.carbs} color={C.carbs} />
          <MacroBar label="Fat" value={total.fat} target={targets.fat} color={C.fat} />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <Btn style={{ flex: 1 }} title="📷  Scan plate" onPress={() => openAdd('camera')} />
        <Btn style={{ flex: 1 }} kind="secondary" title="🔎  My Foods / search" onPress={() => openAdd('search')} />
      </View>

      <Card>
        {left > 0 ? (
          <>
            <H>{Math.round(left)} kcal to go</H>
            <Sub>
              {proteinLeft > 5 ? `Also ${Math.round(proteinLeft)} g protein. ` : 'Protein done ✓. '}
              Quick ways to close the gap — tap to log:
            </Sub>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
              {suggestions.map((b) => (
                <Chip key={b.id} label={`${b.label} · ${b.kcal}`} onPress={() => addBooster(b)} />
              ))}
            </View>
          </>
        ) : (
          <>
            <H>Target hit 🎯</H>
            <Sub>
              {Math.round(-left)} kcal over target. A little over is fine when gaining — consistency matters more than precision.
            </Sub>
          </>
        )}
      </Card>

      {MEALS.map((meal) => {
        const list = entries.filter((e) => (e.meal || 'Snacks') === meal);
        const mk = sumEntries(list).kcal;
        return (
          <Card key={meal}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <H style={{ marginBottom: 4 }}>{meal}</H>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {list.length === 0 && status !== 'fasted' ? (
                  <TouchableOpacity onPress={() => toggleSkip(meal)} style={{ marginRight: 10 }}>
                    <Text style={{ color: skipped.includes(meal) ? C.danger : C.sub, fontSize: 13 }}>
                      {skipped.includes(meal) ? 'Undo skip' : 'Skipped it?'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <Text style={{ color: C.sub }}>{mk} kcal</Text>
              </View>
            </View>
            {list.length === 0 && skipped.includes(meal) ? (
              <Text style={{ color: C.danger, fontSize: 13 }}>
                Skipped · about −{Math.round(baseTargets.kcal * MEAL_SHARE[meal])} kcal{plan.catchUp.on ? ' (added to catch-up)' : ''}
              </Text>
            ) : list.length === 0 ? (
              <Sub>Nothing logged.</Sub>
            ) : null}
            {list.map((e) => (
              <TouchableOpacity
                key={e.id}
                onPress={() => openEdit(e)}
                style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border }}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={{ color: C.text }}>{e.name}</Text>
                  <Text style={{ color: C.sub, fontSize: 12 }}>
                    {e.grams} g · P {Math.round(e.protein)} · C {Math.round(e.carbs)} · F {Math.round(e.fat)}
                    {e.source === 'ai' ? ' · 📷' : e.source === 'barcode' ? ' · ▦' : e.weighed ? ' · ⚖️' : ''}
                  </Text>
                </View>
                <Text style={{ color: C.text, fontWeight: '700' }}>{e.kcal}</Text>
              </TouchableOpacity>
            ))}
          </Card>
        );
      })}

      {entries.length === 0 && status !== 'fasted' && (isPast || isToday) ? (
        <Btn kind="secondary" title={isToday ? "I'm not eating today" : "I didn't eat this day"} onPress={markFasted} style={{ marginBottom: 12 }} />
      ) : null}

      {recents.length ? (
        <Card>
          <H>Eat it again</H>
          <Sub style={{ marginBottom: 8 }}>Tap to re-log the same portion.</Sub>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {recents.map((e) => (
              <Chip key={e.name} label={`${e.name} · ${e.kcal}`} onPress={() => relog(e)} />
            ))}
          </View>
        </Card>
      ) : null}

      <Modal visible={!!edit} transparent animationType="slide" onRequestClose={() => setEdit(null)}>
        <KeyboardSafe>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
          <View style={{ backgroundColor: C.card, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
            {edit ? (
              <>
                <H>{edit.name}</H>
                <Field label="Grams (weigh it for best accuracy)" value={grams} onChangeText={setGrams} keyboardType="numeric" />
                {edit.per100 && Number(grams) ? (
                  <Sub style={{ marginBottom: 12 }}>
                    = {macrosFromPer100(edit.per100, Number(grams)).kcal} kcal
                  </Sub>
                ) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
                  {MEALS.map((m) => (
                    <Chip
                      key={m}
                      label={m}
                      active={edit.meal === m}
                      onPress={() => {
                        store.updateEntry(date, edit.id, { meal: m });
                        setEdit({ ...edit, meal: m });
                      }}
                    />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn
                    style={{ flex: 1 }}
                    kind="danger"
                    title="Delete"
                    onPress={() =>
                      Alert.alert('Delete entry?', edit.name, [
                        { text: 'Cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => {
                            store.removeEntry(date, edit.id);
                            setEdit(null);
                          },
                        },
                      ])
                    }
                  />
                  <Btn style={{ flex: 2 }} title="Save" onPress={saveEdit} />
                </View>
              </>
            ) : null}
          </View>
        </View>
        </KeyboardSafe>
      </Modal>
    </KScroll>
  );
}

function PendingCheck({ d, store, setDate }) {
  const label = d.key === addDays(todayKey(), -1) ? 'Yesterday' : keyToDate(d.key).toDateString().slice(0, 10);
  const empty = d.kind === 'empty';
  return (
    <Card style={{ borderColor: C.carbs }}>
      <H>{label}: {empty ? 'nothing logged' : `only ${d.eaten} of ${d.target} kcal logged`}</H>
      <Sub style={{ marginBottom: 8 }}>
        So the catch-up is right, tell us what happened. Missed meals get added to the next days; forgotten logs are ignored.
      </Sub>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Chip
          label={empty ? "I didn't eat" : "That's all I ate"}
          onPress={() => store.setDayStatus(d.key, empty ? 'fasted' : 'confirmed')}
        />
        <Chip label="I forgot to log" onPress={() => store.setDayStatus(d.key, 'forgot')} />
        <Chip label="Log it now" onPress={() => setDate(d.key)} />
      </View>
    </Card>
  );
}
