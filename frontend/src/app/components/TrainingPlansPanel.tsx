import {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';

import {
    deleteTrainingPlan,
    getTrainingPlans,
    setTrainingPlanArchived,
} from '../../features/trainingplan/api/trainingPlans.ts';

import {
    deleteWorkoutLog,
    getWorkoutLogs,
} from '../../features/workoutlog/api/workoutLogs.ts';

import {ApiError} from '../../shared/api/client.ts';

import CreateWorkoutLogForm from '../../features/workoutlog/components/CreateWorkoutLogForm.tsx';
import EditWorkoutLogForm from '../../features/workoutlog/components/EditWorkoutLogForm.tsx';
import GenerateTrainingPlanForm from '../../features/trainingplan/components/GenerateTrainingPlanForm.tsx';
import CreateTrainingPlanForm from '../../features/trainingplan/components/CreateTrainingPlanForm.tsx';
import EditTrainingPlanForm from '../../features/trainingplan/components/EditTrainingPlanForm.tsx';
import RenameTrainingPlanForm from '../../features/trainingplan/components/RenameTrainingPlanForm.tsx';
import TodayWorkoutCard from '../../features/dashboard/components/TodayWorkoutCard.tsx';
import TrainingAssistantPanel from '../../features/assistant/components/TrainingAssistantPanel.tsx';
import TrainingPlanProgressSummary from '../../features/trainingplan/components/TrainingPlanProgressSummary.tsx';
import WeeklyTrainingOverview from '../../features/dashboard/components/WeeklyTrainingOverview.tsx';

import type {WorkoutLog} from '../../features/workoutlog/types.ts';
import type {
    GoalType,
    TrainingPlan,
} from '../../features/trainingplan/types.ts';
import type {DistanceUnit} from '../../shared/types/units.ts';
import type {DashboardView} from './AppSidebar.tsx';

type PlanState =
    | {
    status: 'loading';
    plans: TrainingPlan[];
    logs: WorkoutLog[] | null;
}
    | {
    status: 'success';
    plans: TrainingPlan[];
    logs: WorkoutLog[];
}
    | {
    status: 'error';
    message: string;
    plans: TrainingPlan[];
    logs: WorkoutLog[] | null;
};

type ArchiveState =
    | {status: 'idle'}
    | {status: 'saving'; planId: string}
    | {status: 'error'; message: string};

type LogDeleteState =
    | {status: 'idle'}
    | {status: 'deleting'; logId: string}
    | {status: 'error'; message: string};

type PlanDeleteState =
    | {status: 'idle'}
    | {status: 'deleting'; planId: string}
    | {status: 'error'; message: string};

const goalLabels: Record<GoalType, string> = {
    GENERAL_FITNESS: 'General fitness',
    FIVE_K: '5K',
    TEN_K: '10K',
    HALF_MARATHON: 'Half marathon',
    MARATHON: 'Marathon',
};

const distanceLabels: Record<DistanceUnit, string> = {
    MILES: 'Miles',
    KILOMETERS: 'Kilometers',
};

export default function TrainingPlansPanel(
    props: {
        athleteId: string;
        activeView?: DashboardView;
        children?: ReactNode;
        settingsContent?: ReactNode;
    },
) {
    const [planState, setPlanState] = useState<PlanState>({
        status: 'loading',
        plans: [],
        logs: null,
    });

    const [reloadCount, setReloadCount] = useState(0);
    const [renamingPlanId, setRenamingPlanId] =
        useState<string | null>(null);
    const [editingPlanId, setEditingPlanId] =
        useState<string | null>(null);
    const [planEditSaving, setPlanEditSaving] = useState(false);
    const [editingLogId, setEditingLogId] =
        useState<string | null>(null);
    const [planMessage, setPlanMessage] =
        useState<string | null>(null);
    const [showArchived, setShowArchived] = useState(false);

    const [archiveState, setArchiveState] =
        useState<ArchiveState>({status: 'idle'});

    const [showGenerationForm, setShowGenerationForm] = useState(false);
    const [generationFormVersion, setGenerationFormVersion] = useState(0);

    const [showCustomForm, setShowCustomForm] = useState(false);
    const [customFormVersion, setCustomFormVersion] = useState(0);

    const [logDeleteState, setLogDeleteState] =
        useState<LogDeleteState>({status: 'idle'});

    const [planDeleteState, setPlanDeleteState] =
        useState<PlanDeleteState>({status: 'idle'});

    const archivePending = useRef(false);
    const deletePending = useRef(false);
    const loadController = useRef<AbortController | null>(null);

    const archiving = archiveState.status === 'saving';

    const deleting =
        logDeleteState.status === 'deleting'
        || planDeleteState.status === 'deleting';

    const generationFormId = `plan-generation-${props.athleteId}`;
    const customFormId = `custom-plan-${props.athleteId}`;

    const showDashboard =
        props.activeView === undefined
        || props.activeView === 'dashboard';

    const showTrainingPlans =
        props.activeView === undefined
        || props.activeView === 'training-plans';

    useEffect(() => {
        const controller = new AbortController();
        loadController.current = controller;

        async function loadPlansAndLogs() {
            try {
                const [plans, logs] = await Promise.all([
                    getTrainingPlans(
                        props.athleteId,
                        controller.signal,
                    ),
                    getWorkoutLogs(
                        props.athleteId,
                        controller.signal,
                    ),
                ]);

                if (!controller.signal.aborted) {
                    setPlanState({
                        status: 'success',
                        plans,
                        logs,
                    });

                    setRenamingPlanId(currentId =>
                        plans.some(plan => plan.id === currentId)
                            ? currentId
                            : null,
                    );

                    setEditingPlanId(currentId =>
                        plans.some(plan => plan.id === currentId)
                            ? currentId
                            : null,
                    );

                    setEditingLogId(currentId =>
                        logs.some(log => log.id === currentId)
                            ? currentId
                            : null,
                    );
                }
            } catch (error: unknown) {
                if (controller.signal.aborted) {
                    return;
                }

                setPlanState(current => ({
                    status: 'error',
                    plans: current.plans,
                    logs: current.logs,
                    message:
                        error instanceof ApiError
                            ? error.message
                            : 'Unable to load training plans and workout logs. Please try again.',
                }));
            }
        }

        void loadPlansAndLogs();

        return () => {
            controller.abort();

            if (loadController.current === controller) {
                loadController.current = null;
            }
        };
    }, [props.athleteId, reloadCount]);

    function reloadPlans() {
        if (deletePending.current || planEditSaving) {
            return;
        }

        setLogDeleteState({status: 'idle'});
        setPlanDeleteState({status: 'idle'});
        setRenamingPlanId(null);
        setEditingPlanId(null);
        setEditingLogId(null);
        setPlanMessage(null);

        setArchiveState(current =>
            current.status === 'saving'
                ? current
                : {status: 'idle'},
        );

        setPlanState(current => ({
            status: 'loading',
            plans: current.plans,
            logs: current.logs,
        }));

        setReloadCount(count => count + 1);
    }

    function handlePlanGenerated() {
        setShowGenerationForm(false);
        setGenerationFormVersion(version => version + 1);
        setPlanMessage('New plan generated');
        setReloadCount(count => count + 1);
    }

    function handleCustomPlanCreated(plan: TrainingPlan) {
        setShowCustomForm(false);
        setCustomFormVersion(version => version + 1);
        setPlanMessage(`Created custom plan: ${plan.name}`);

        setPlanState(current => ({
            ...current,
            plans: [
                plan,
                ...current.plans.filter(
                    existing => existing.id !== plan.id,
                ),
            ],
        }));

        setReloadCount(count => count + 1);
    }

    function startEditingPlan(planId: string) {
        if (
            archivePending.current
            || deletePending.current
            || planEditSaving
        ) {
            return;
        }

        setRenamingPlanId(null);
        setEditingPlanId(planId);
        setPlanMessage(null);
    }

    function handlePlanUpdated(plan: TrainingPlan) {
        setPlanState(current => ({
            ...current,
            plans: current.plans.map(existing =>
                existing.id === plan.id ? plan : existing,
            ),
        }));

        setEditingPlanId(null);
        setPlanMessage(`Updated training plan: ${plan.name}`);
        setReloadCount(count => count + 1);
    }

    function startRenamingPlan(planId: string) {
        if (
            archivePending.current
            || deletePending.current
            || planEditSaving
        ) {
            return;
        }

        setPlanDeleteState({status: 'idle'});
        setPlanMessage(null);
        setRenamingPlanId(planId);
        setEditingPlanId(null);
    }

    function startEditingLog(logId: string) {
        if (deletePending.current) {
            return;
        }

        setLogDeleteState({status: 'idle'});
        setPlanDeleteState({status: 'idle'});
        setPlanMessage(null);
        setEditingLogId(logId);
    }

    function handlePlanRenamed(renamedPlan: TrainingPlan) {
        setPlanState(current => {
            if (current.logs === null) {
                return current;
            }

            return {
                ...current,
                plans: current.plans.map(plan =>
                    plan.id === renamedPlan.id
                        ? renamedPlan
                        : plan,
                ),
            };
        });

        setRenamingPlanId(currentId =>
            currentId === renamedPlan.id ? null : currentId,
        );

        setPlanMessage(`Renamed plan to ${renamedPlan.name}.`);
        setReloadCount(count => count + 1);
    }

    async function handleArchiveChange(plan: TrainingPlan) {
        if (
            archivePending.current
            || deletePending.current
            || renamingPlanId === plan.id
            || editingPlanId === plan.id
            || planEditSaving
        ) {
            return;
        }

        archivePending.current = true;

        setPlanDeleteState({status: 'idle'});
        setPlanMessage(null);
        setArchiveState({
            status: 'saving',
            planId: plan.id,
        });

        let updatedPlan: TrainingPlan;

        try {
            updatedPlan = await setTrainingPlanArchived(plan.id, {
                archived: !plan.archived,
            });
        } catch (error: unknown) {
            setArchiveState({
                status: 'error',
                message:
                    error instanceof ApiError
                        ? error.message
                        : 'Unable to confirm the archive change. Refresh training plans to check its status.',
            });

            return;
        } finally {
            archivePending.current = false;
        }

        setPlanState(current => {
            if (current.status !== 'success') {
                return current;
            }

            return {
                ...current,
                plans: current.plans.map(existing =>
                    existing.id === updatedPlan.id
                        ? updatedPlan
                        : existing,
                ),
            };
        });

        setArchiveState({status: 'idle'});

        setPlanMessage(
            `${updatedPlan.archived ? 'Archived' : 'Restored'} ${updatedPlan.name}.`,
        );

        setReloadCount(count => count + 1);
    }

    function handleLogSaved(log: WorkoutLog) {
        setPlanState(current => {
            if (current.status !== 'success') {
                return current;
            }

            return {
                ...current,
                logs: [
                    ...current.logs.filter(
                        existing =>
                            existing.plannedWorkoutId
                            !== log.plannedWorkoutId,
                    ),
                    log,
                ],
            };
        });

        setEditingLogId(currentId =>
            currentId === log.id ? null : currentId,
        );

        setPlanMessage('Workout log saved.');
        setReloadCount(count => count + 1);
    }

    async function handleDeleteLog(
        log: WorkoutLog,
        workoutTitle: string,
    ) {
        if (deletePending.current || archivePending.current) {
            return;
        }

        const confirmed = window.confirm(
            `Delete the workout log for "${workoutTitle}" (${log.completedDate})?\n\n`
            + 'This permanently removes its recorded measurements and notes.',
        );

        if (!confirmed) {
            return;
        }

        deletePending.current = true;

        setPlanDeleteState({status: 'idle'});
        setLogDeleteState({
            status: 'deleting',
            logId: log.id,
        });
        setPlanMessage(null);

        try {
            await deleteWorkoutLog(log.id);
        } catch (error: unknown) {
            setLogDeleteState({
                status: 'error',
                message:
                    error instanceof ApiError
                        ? error.message
                        : 'Unable to confirm deletion. Refresh training plans to check whether the log was deleted.',
            });

            return;
        } finally {
            deletePending.current = false;
        }

        loadController.current?.abort();

        setPlanState(current => {
            if (current.logs === null) {
                return current;
            }

            return {
                ...current,
                logs: current.logs.filter(
                    existing => existing.id !== log.id,
                ),
            };
        });

        setEditingLogId(currentId =>
            currentId === log.id ? null : currentId,
        );

        setLogDeleteState({status: 'idle'});
        setPlanMessage('Workout log deleted.');
        setReloadCount(count => count + 1);
    }

    async function handleDeletePlan(plan: TrainingPlan) {
        if (
            deletePending.current
            || archivePending.current
            || renamingPlanId === plan.id
            || editingPlanId === plan.id
            || planEditSaving
        ) {
            return;
        }

        const confirmed = window.confirm(
            `Permanently delete "${plan.name}"?\n\n`
            + 'This deletes the plan, its weeks, scheduled workouts, and all associated workout logs. '
            + 'Their recorded measurements will also be removed from dashboard totals.',
        );

        if (!confirmed) {
            return;
        }

        const workoutIds = new Set(
            plan.weeks.flatMap(week =>
                week.workouts.map(workout => workout.id),
            ),
        );

        const deletedLogIds = new Set(
            (planState.logs ?? [])
                .filter(log =>
                    workoutIds.has(log.plannedWorkoutId),
                )
                .map(log => log.id),
        );

        deletePending.current = true;

        setPlanDeleteState({
            status: 'deleting',
            planId: plan.id,
        });
        setLogDeleteState({status: 'idle'});
        setArchiveState({status: 'idle'});
        setPlanMessage(null);

        try {
            await deleteTrainingPlan(plan.id);
        } catch (error: unknown) {
            setPlanDeleteState({
                status: 'error',
                message:
                    error instanceof ApiError
                        ? error.message
                        : 'Unable to confirm plan deletion. Refresh training plans to check whether the plan was deleted.',
            });

            return;
        } finally {
            deletePending.current = false;
        }

        loadController.current?.abort();

        setPlanState(current => {
            if (current.logs === null) {
                return current;
            }

            return {
                ...current,
                plans: current.plans.filter(
                    existing => existing.id !== plan.id,
                ),
                logs: current.logs.filter(
                    log => !workoutIds.has(log.plannedWorkoutId),
                ),
            };
        });

        setRenamingPlanId(currentId =>
            currentId === plan.id ? null : currentId,
        );

        setEditingLogId(currentId =>
            currentId !== null && deletedLogIds.has(currentId)
                ? null
                : currentId,
        );

        setPlanDeleteState({status: 'idle'});
        setPlanMessage(`Deleted "${plan.name}" and its workout logs.`);
        setReloadCount(count => count + 1);
    }

    const visiblePlans =
        planState.status === 'success'
            ? planState.plans.filter(
                plan => showArchived || !plan.archived,
            )
            : [];

    const logsByWorkoutId = new Map<string, WorkoutLog>();

    if (planState.status === 'success') {
        for (const log of planState.logs) {
            logsByWorkoutId.set(log.plannedWorkoutId, log);
        }
    }

    return (
        <div className="training-workspace">
            <div className="training-workspace-main">
                {logDeleteState.status === 'error' && (
                    <p role="alert">{logDeleteState.message}</p>
                )}

                {planDeleteState.status === 'error' && (
                    <p role="alert">{planDeleteState.message}</p>
                )}

                <section
                    className="dashboard-view"
                    aria-label="Training dashboard"
                    hidden={!showDashboard}
                >
                    {planState.status === 'loading' && (
                        <p role="status">
                            {planState.logs === null
                                ? 'Loading your training data...'
                                : 'Refreshing your training data...'}
                        </p>
                    )}

                    {planState.status === 'error' && (
                        <div className="workspace-load-error">
                            <p role="alert">{planState.message}</p>

                            {planState.logs !== null && (
                                <p>Showing previously loaded training data.</p>
                            )}

                            <button
                                type="button"
                                onClick={reloadPlans}
                                disabled={
                                    archiving
                                    || deleting
                                    || planEditSaving
                                }
                            >
                                Retry
                            </button>
                        </div>
                    )}

                    {planState.logs !== null && (
                        <>
                            <TodayWorkoutCard
                                athleteId={props.athleteId}
                                plans={planState.plans}
                                logs={planState.logs}
                            />

                            <WeeklyTrainingOverview
                                athleteId={props.athleteId}
                                plans={planState.plans}
                                logs={planState.logs}
                            />
                        </>
                    )}
                </section>

                <section
                    className="training-plans"
                    aria-label="Training plans"
                    hidden={!showTrainingPlans}
                >
                    <header className="training-plans-header">
                        <h2>Training plans</h2>

                        <div className="plan-form-actions">
                            <button
                                type="button"
                                onClick={reloadPlans}
                                disabled={
                                    planState.status === 'loading'
                                    || archiving
                                    || deleting
                                    || planEditSaving
                                }
                            >
                                {planState.status === 'error'
                                    ? 'Retry'
                                    : 'Refresh'}
                            </button>

                            <button
                                type="button"
                                aria-expanded={showCustomForm}
                                aria-controls={customFormId}
                                onClick={() => {
                                    setShowCustomForm(current => !current);
                                    setShowGenerationForm(false);
                                }}
                                disabled={
                                    archiving
                                    || deleting
                                    || planEditSaving
                                }
                            >
                                {showCustomForm
                                    ? 'Hide custom form'
                                    : 'Create custom plan'}
                            </button>

                            <button
                                type="button"
                                aria-expanded={showGenerationForm}
                                aria-controls={generationFormId}
                                onClick={() => {
                                    setShowGenerationForm(current => !current);
                                    setShowCustomForm(false);
                                }}
                                disabled={
                                    archiving
                                    || deleting
                                    || planEditSaving
                                }
                            >
                                <span aria-hidden="true">
                                    {showGenerationForm ? '−' : '+'}
                                </span>

                                {showGenerationForm
                                    ? 'Hide AI form'
                                    : 'Generate with AI'}
                            </button>
                        </div>
                    </header>

                    <section
                        id={customFormId}
                        aria-label="Custom training plan"
                        hidden={!showCustomForm}
                    >
                        <CreateTrainingPlanForm
                            key={customFormVersion}
                            athleteId={props.athleteId}
                            onCreated={handleCustomPlanCreated}
                        />
                    </section>

                    <section
                        id={generationFormId}
                        aria-label="New training plan"
                        hidden={!showGenerationForm}
                    >
                        <GenerateTrainingPlanForm
                            key={generationFormVersion}
                            athleteId={props.athleteId}
                            onGenerated={handlePlanGenerated}
                        />
                    </section>

                    {planMessage !== null && (
                        <p role="status" className="plan-update-message">
                            {planMessage}
                        </p>
                    )}

                    {archiveState.status === 'saving' && (
                        <p role="status">Updating plan archive status...</p>
                    )}

                    {archiveState.status === 'error' && (
                        <p role="alert">{archiveState.message}</p>
                    )}

                    {planState.status === 'success'
                        && planState.plans.length > 0 && (
                            <p className="plan-archive-filter">
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={showArchived}
                                        onChange={event =>
                                            setShowArchived(
                                                event.currentTarget.checked,
                                            )
                                        }
                                        disabled={
                                            archiving
                                            || deleting
                                            || planEditSaving
                                        }
                                    />
                                    Show archived plans
                                </label>
                            </p>
                        )}

                    {planState.status === 'loading' && (
                        <p role="status">
                            Loading training plans and workout logs...
                        </p>
                    )}

                    {planState.status === 'error' && (
                        <p role="alert">{planState.message}</p>
                    )}

                    {planState.status === 'success' && (
                        visiblePlans.length === 0 ? (
                            <p>
                                {planState.plans.length === 0
                                    ? 'No training plans yet. Create a custom plan or generate one with AI.'
                                    : 'No active training plans. Select "Show archived plans" to view or restore archived plans.'}
                            </p>
                        ) : (
                            <div className="plan-list">
                                {visiblePlans.map(plan => (
                                    <article
                                        key={plan.id}
                                        className="plan-card"
                                        data-archived={plan.archived}
                                    >
                                        <header className="plan-card-header">
                                            <h3>{plan.name}</h3>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    startEditingPlan(plan.id)
                                                }
                                                aria-expanded={
                                                    editingPlanId === plan.id
                                                }
                                                disabled={
                                                    archiving
                                                    || deleting
                                                    || planEditSaving
                                                    || renamingPlanId === plan.id
                                                }
                                            >
                                                Edit plan
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    startRenamingPlan(plan.id)
                                                }
                                                disabled={
                                                    archiving
                                                    || deleting
                                                    || planEditSaving
                                                    || editingPlanId === plan.id
                                                }
                                            >
                                                Rename plan
                                            </button>
                                        </header>

                                        {editingPlanId === plan.id && (
                                            <EditTrainingPlanForm
                                                key={plan.id}
                                                plan={plan}
                                                logs={planState.logs}
                                                onUpdated={handlePlanUpdated}
                                                onCancel={() =>
                                                    setEditingPlanId(null)
                                                }
                                                onSavingChange={
                                                    setPlanEditSaving
                                                }
                                            />
                                        )}

                                        {renamingPlanId === plan.id && (
                                            <RenameTrainingPlanForm
                                                key={plan.id}
                                                plan={plan}
                                                onRenamed={handlePlanRenamed}
                                                onCancel={() =>
                                                    setRenamingPlanId(null)
                                                }
                                            />
                                        )}

                                        <div className="plan-archive-actions">
                                            <p>
                                                Status:{' '}
                                                {plan.archived
                                                    ? 'Archived'
                                                    : 'Active'}
                                            </p>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleArchiveChange(plan)
                                                }
                                                disabled={
                                                    archiving
                                                    || deleting
                                                    || renamingPlanId === plan.id
                                                    || editingPlanId === plan.id
                                                    || planEditSaving
                                                }
                                            >
                                                {archiveState.status === 'saving'
                                                && archiveState.planId === plan.id
                                                    ? (
                                                        plan.archived
                                                            ? 'Restoring...'
                                                            : 'Archiving...'
                                                    )
                                                    : (
                                                        plan.archived
                                                            ? 'Restore plan'
                                                            : 'Archive plan'
                                                    )}
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleDeletePlan(plan)
                                                }
                                                disabled={
                                                    archiving
                                                    || deleting
                                                    || renamingPlanId === plan.id
                                                    || editingPlanId === plan.id
                                                    || planEditSaving
                                                }
                                            >
                                                {planDeleteState.status === 'deleting'
                                                && planDeleteState.planId === plan.id
                                                    ? 'Deleting...'
                                                    : 'Delete plan'}
                                            </button>
                                        </div>

                                        <p>
                                            {plan.startDate} – {plan.endDate}
                                        </p>

                                        <p>
                                            Goal: {goalLabels[plan.goal.type]}
                                        </p>

                                        <p>
                                            Goal target date:{' '}
                                            {plan.goal.targetDate}
                                        </p>

                                        {plan.goal.targetTimeMinutes !== null && (
                                            <p>
                                                Target finish time:{' '}
                                                {plan.goal.targetTimeMinutes} min
                                            </p>
                                        )}

                                        <p>
                                            Training days per week:{' '}
                                            {plan.availableTrainingDaysPerWeek}
                                        </p>

                                        <p>
                                            Preferred distance unit:{' '}
                                            {distanceLabels[plan.distanceUnit]}
                                        </p>

                                        <TrainingPlanProgressSummary
                                            plan={plan}
                                            logs={planState.logs}
                                        />

                                        <details>
                                            <summary>View workouts</summary>

                                            {plan.weeks.map(week => (
                                                <section
                                                    key={week.weekNumber}
                                                    className="plan-week"
                                                >
                                                    <h4>Week {week.weekNumber}</h4>
                                                    <p>Starts {week.startDate}</p>

                                                    <ul className="workout-list">
                                                        {week.workouts.map(workout => {
                                                            const log =
                                                                logsByWorkoutId.get(
                                                                    workout.id,
                                                                );

                                                            return (
                                                                <li key={workout.id}>
                                                                    <h5>
                                                                        {workout.title}
                                                                    </h5>

                                                                    <p>
                                                                        Scheduled:{' '}
                                                                        {workout.scheduledDate}
                                                                    </p>

                                                                    <p className="workout-status">
                                                                        {log
                                                                            ? 'Completed'
                                                                            : 'Not logged'}
                                                                    </p>

                                                                    {workout.targetDistance !== null
                                                                        && workout.distanceUnit !== null && (
                                                                            <p>
                                                                                Planned distance:{' '}
                                                                                {workout.targetDistance}{' '}
                                                                                {workout.distanceUnit === 'MILES'
                                                                                    ? 'mi'
                                                                                    : 'km'}
                                                                            </p>
                                                                        )}

                                                                    {workout.targetDurationMinutes !== null && (
                                                                        <p>
                                                                            Planned duration:{' '}
                                                                            {workout.targetDurationMinutes} min
                                                                        </p>
                                                                    )}

                                                                    <p className="workout-instructions">
                                                                        {workout.instructions}
                                                                    </p>

                                                                    {log ? (
                                                                        <div className="workout-log">
                                                                            {editingLogId === log.id ? (
                                                                                <EditWorkoutLogForm
                                                                                    key={log.id}
                                                                                    log={log}
                                                                                    onUpdated={handleLogSaved}
                                                                                    onCancel={() =>
                                                                                        setEditingLogId(null)
                                                                                    }
                                                                                />
                                                                            ) : (
                                                                                <>
                                                                                    <header
                                                                                        className="workout-log-header"
                                                                                        style={{flexWrap: 'wrap'}}
                                                                                    >
                                                                                        <h6>Completion details</h6>

                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() =>
                                                                                                startEditingLog(log.id)
                                                                                            }
                                                                                            disabled={deleting}
                                                                                        >
                                                                                            Edit log
                                                                                        </button>

                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() =>
                                                                                                void handleDeleteLog(
                                                                                                    log,
                                                                                                    workout.title,
                                                                                                )
                                                                                            }
                                                                                            disabled={deleting || archiving}
                                                                                        >
                                                                                            {logDeleteState.status === 'deleting'
                                                                                            && logDeleteState.logId === log.id
                                                                                                ? 'Deleting...'
                                                                                                : 'Delete log'}
                                                                                        </button>
                                                                                    </header>

                                                                                    <p>
                                                                                        Completed:{' '}
                                                                                        {log.completedDate}
                                                                                    </p>

                                                                                    {log.actualDistance !== null
                                                                                        && log.distanceUnit !== null && (
                                                                                            <p>
                                                                                                Actual distance:{' '}
                                                                                                {log.actualDistance}{' '}
                                                                                                {log.distanceUnit === 'MILES'
                                                                                                    ? 'mi'
                                                                                                    : 'km'}
                                                                                            </p>
                                                                                        )}

                                                                                    {log.actualDurationMinutes !== null && (
                                                                                        <p>
                                                                                            Actual duration:{' '}
                                                                                            {log.actualDurationMinutes} min
                                                                                        </p>
                                                                                    )}

                                                                                    {typeof log.stepCount === 'number' && (
                                                                                        <p>
                                                                                            Steps:{' '}
                                                                                            {log.stepCount.toLocaleString()}
                                                                                        </p>
                                                                                    )}

                                                                                    {typeof log.caloriesBurnedKcal === 'number' && (
                                                                                        <p>
                                                                                            Calories burned:{' '}
                                                                                            {log.caloriesBurnedKcal.toLocaleString()} kcal
                                                                                        </p>
                                                                                    )}

                                                                                    {typeof log.averageHeartRateBpm === 'number' && (
                                                                                        <p>
                                                                                            Average heart rate:{' '}
                                                                                            {log.averageHeartRateBpm.toLocaleString()} bpm
                                                                                        </p>
                                                                                    )}

                                                                                    {log.notes !== null && (
                                                                                        <p className="workout-log-notes">
                                                                                            Notes: {log.notes}
                                                                                        </p>
                                                                                    )}
                                                                                </>
                                                                            )}
                                                                        </div>
                                                                    ) : (
                                                                        <details className="workout-log-details">
                                                                            <summary>
                                                                                Log workout
                                                                            </summary>

                                                                            <CreateWorkoutLogForm
                                                                                planId={plan.id}
                                                                                workoutId={workout.id}
                                                                                onCreated={handleLogSaved}
                                                                            />
                                                                        </details>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                </section>
                                            ))}
                                        </details>
                                    </article>
                                ))}
                            </div>
                        )
                    )}
                </section>

                <section
                    className="profile-view"
                    aria-label="Athlete profile"
                    hidden={props.activeView !== 'profile'}
                >
                    {props.children}
                </section>

                {props.activeView === 'settings' && (
                    <section
                        className="settings-view"
                        aria-label="Account settings"
                    >
                        {props.settingsContent}
                    </section>
                )}
            </div>

            <aside
                className="assistant-sidebar"
                aria-label="Training assistant"
            >
                <TrainingAssistantPanel
                    athleteId={props.athleteId}
                    plans={planState.plans}
                />
            </aside>
        </div>
    );
}