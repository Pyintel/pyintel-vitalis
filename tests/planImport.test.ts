import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMealTemplatesPrompt,
  buildTrainingPlanPrompt,
  parseMealTemplatesJson,
  parseTrainingPlanOrBundleJson,
} from '../src/utils/planImport.ts';

test('buildMealTemplatesPrompt includes user targets and care plan notes when provided', () => {
  const prompt = buildMealTemplatesPrompt({
    config: {
      schemaVersion: 1,
      goal: 'fat_loss',
      dietStyle: 'high_protein',
      restrictions: ['no_dairy'],
      targets: { calories: 2300, proteinG: 150, custom: { sodiumMg: 2000 } },
      meals: ['Meal 1', 'Meal 2'],
    },
    dietNotes: ['Avoid dairy within 1-2h of Ferrous Sulfate'],
  });

  assert.match(prompt, /2300/);
  assert.match(prompt, /Avoid dairy within 1-2h of Ferrous Sulfate/);
  assert.match(prompt, /vitalis_meal_templates/);
});

test('parseMealTemplatesJson handles fenced JSON and prose around JSON', () => {
  const raw = `Here is your plan!\n\`\`\`json\n${JSON.stringify({
    schemaVersion: 1,
    type: 'vitalis_meal_templates',
    templates: [
      {
        slot: 'Lunch',
        name: 'Chicken & Rice Bowl',
        calories: 620,
        proteinG: 52,
        carbsG: 65,
        fatG: 14,
        fiberG: 10,
        sodiumMg: 240,
        dairyTagged: false,
        ironFriendly: true,
        items: ['150g chicken breast', '200g brown rice'],
      },
    ],
  })}\n\`\`\`\nEnjoy!`;

  const res = parseMealTemplatesJson(raw);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.templates.length, 1);
    assert.equal(res.data.templates[0].sodiumMg, 240);
    assert.equal(res.data.templates[0].ironFriendly, true);
  }
});

test('parseMealTemplatesJson rejects newer schemaVersion and missing templates', () => {
  assert.equal(parseMealTemplatesJson('{"schemaVersion":99,"templates":[]}').ok, false);
  assert.equal(parseMealTemplatesJson('{"hello":"world"}').ok, false);
});

test('buildTrainingPlanPrompt exposes schema and constraints', () => {
  const prompt = buildTrainingPlanPrompt({ notes: 'Recovering hemoglobin — keep RIR 1-2.' });
  assert.match(prompt, /vitalis_training_plan/);
  assert.match(prompt, /Recovering hemoglobin/);
  assert.match(prompt, /bodyweightBackup/);
});

test('parseTrainingPlanOrBundleJson parses trainingPlan and optional cyclePlan', () => {
  const res = parseTrainingPlanOrBundleJson(
    JSON.stringify({
      schemaVersion: 1,
      type: 'vitalis_training_plan',
      trainingPlan: {
        name: '3-Day Full Body',
        weeklySchedule: [
          {
            day: 'Mon',
            label: 'Workout A',
            title: 'Squat & Push Focus',
            focus: 'Squat & Push',
            isTrainingDay: true,
            exercises: [
              {
                name: 'Back Squat',
                zone: 'legs',
                targetSets: 3,
                repRange: '6-8',
                restSeconds: 150,
                substitutes: ['Goblet Squat'],
                formCues: 'Brace core, control depth.',
                rirTarget: '1-2 RIR',
                loadType: 'lower',
              },
            ],
          },
        ],
        bodyweightBackup: [
          {
            name: 'Push-Ups',
            zone: 'chest',
            targetSets: 3,
            repRange: 'AMRAP-2',
            restSeconds: 60,
            substitutes: [],
            formCues: 'Keep straight line head to heels.',
            rirTarget: '2 RIR',
            loadType: 'bodyweight',
          },
        ],
      },
      cyclePlan: {
        startDate: '2027-01-01',
        endDate: '2027-04-01',
        gymStartDate: '2027-01-01',
        startWeightKg: 100,
        milestoneMinKg: 92,
        milestoneMaxKg: 95,
        longTermGoalKg: 82,
        stepRampPhases: [
          { label: 'Weeks 1-2', startWeek: 1, endWeek: 2, minSteps: 6000, maxSteps: 6000 },
        ],
        checkpoints: [
          { title: 'Lab recheck', dueDate: '2027-04-01', category: 'lab' },
        ],
      },
    })
  );

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.bundle.trainingPlan?.name, '3-Day Full Body');
    assert.equal(res.bundle.trainingPlan?.weeklySchedule.length, 1);
    assert.equal(res.bundle.trainingPlan?.bodyweightBackup.length, 1);
    assert.equal(res.bundle.cyclePlan?.startDate, '2027-01-01');
    assert.equal(res.bundle.cyclePlan?.checkpoints.length, 1);
  }
});
