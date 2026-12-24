package com.dando.pacepilot.workoutlog.service;

import com.dando.pacepilot.athlete.domain.AthleteProfile;
import com.dando.pacepilot.athlete.domain.ExperienceLevel;
import com.dando.pacepilot.athlete.domain.Gender;
import com.dando.pacepilot.athlete.service.AthleteProfileService;
import com.dando.pacepilot.shared.domain.DistanceUnit;
import com.dando.pacepilot.shared.domain.WeightUnit;
import com.dando.pacepilot.trainingplan.domain.FitnessGoal;
import com.dando.pacepilot.trainingplan.domain.GoalType;
import com.dando.pacepilot.trainingplan.domain.PlannedWorkout;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.domain.TrainingWeek;
import com.dando.pacepilot.trainingplan.domain.WorkoutType;
import com.dando.pacepilot.trainingplan.service.TrainingPlanService;
import com.dando.pacepilot.workoutlog.api.CreateWorkoutLogRequest;
import com.dando.pacepilot.workoutlog.api.UpdateWorkoutLogRequest;
import com.dando.pacepilot.workoutlog.domain.WorkoutLog;
import com.dando.pacepilot.workoutlog.exception.WorkoutAlreadyLoggedException;
import com.dando.pacepilot.workoutlog.exception.WorkoutLogNotFoundException;
import com.dando.pacepilot.workoutlog.persistence.WorkoutLogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WorkoutLogServiceTest {

    @Mock
    private WorkoutLogRepository logRepository;

    @Mock
    private TrainingPlanService planService;

    @Mock
    private AthleteProfileService profileService;

    private WorkoutLogService service;

    private final LocalDate startDate = LocalDate.of(2026, 1, 5);

    private final AthleteProfile currentProfile = new AthleteProfile(
            UUID.randomUUID(),
            "Alex Runner",
            LocalDate.of(1995, 5, 20),
            70.0,
            WeightUnit.KILOGRAMS,
            Gender.FEMALE,
            ExperienceLevel.BEGINNER
    );

    private final PlannedWorkout workout = new PlannedWorkout(
            UUID.randomUUID(),
            startDate,
            WorkoutType.REST,
            "Rest day",
            null,
            null,
            null,
            "Rest or enjoy gentle movement."
    );

    @BeforeEach
    void setUp() {
        service = new WorkoutLogService(logRepository, planService, profileService);
    }

    @Test
    void recordsMetricsForAPlannedRestDay() {
        // create dummy training plan with a rest day
        TrainingPlan plan = planWithRestDay();

        // create a request to log a workout for the rest day
        CreateWorkoutLogRequest request = new CreateWorkoutLogRequest(
                startDate,
                1.5,
                DistanceUnit.MILES,
                25,
                3200,
                150,
                95,
                "Gentle walk."
        );

        // mock the training plan service to return the plan when queried by its ID
        when(planService.getPlanByIdForUpdate(plan.id())).thenReturn(plan);

        // mock the workout log repository to return empty when checking for an existing log for the planned workout
        when(logRepository.findByPlannedWorkoutId(workout.id())).thenReturn(Optional.empty());

        // mock the workout log repository to return the saved log when saving a new log
        when(logRepository.save(any(WorkoutLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // call the service method to create a new workout log for the planned rest day
        WorkoutLog created = service.createLog(plan.id(), workout.id(), request);

        assertNotNull(created.id());

        // verify that the created log matches the expected values
        assertEquals(
                new WorkoutLog(
                        created.id(),
                        currentProfile.id(),
                        workout.id(),
                        startDate,
                        1.5,
                        DistanceUnit.MILES,
                        25,
                        3200,
                        150,
                        95,
                        "Gentle walk."
                ),
                created
        );

        // verify that the repository's save method was called with the created log
        verify(logRepository).save(created);
    }

    @Test
    void rejectsASecondLogForTheSameWorkout() {
        // create dummy training plan with a rest day
        TrainingPlan plan = planWithRestDay();

        // create existing dummy workout log for the planned rest day
        WorkoutLog existing = logFor(currentProfile.id());

        // create a request to log a workout for the same planned rest day
        CreateWorkoutLogRequest request = new CreateWorkoutLogRequest(
                startDate,
                null,
                null,
                null,
                null,
                null,
                null,
                null
        );

        // mock the training plan service to return the plan when queried by its ID
        when(planService.getPlanByIdForUpdate(plan.id())).thenReturn(plan);

        // mock the workout log repository to return the existing log when checking for an existing log for the planned workout
        when(logRepository.findByPlannedWorkoutId(workout.id())).thenReturn(Optional.of(existing));

        // verify that the service throws WorkoutAlreadyLoggedException when trying to create a second log for the same workout
        assertThrows(WorkoutAlreadyLoggedException.class, () -> service.createLog(plan.id(), workout.id(), request));

        // verify that the repository's save method was never called since the log creation was rejected
        verify(logRepository, never()).save(any());
    }

    @Test
    void updatesAnOwnedLogAndClearsOptionalMetrics() {
        // create existing dummy workout log for the current athlete
        WorkoutLog existing = logFor(currentProfile.id());

        UpdateWorkoutLogRequest request = new UpdateWorkoutLogRequest(
                startDate.plusDays(1),
                2.0,
                DistanceUnit.KILOMETERS,
                32,
                null,
                null,
                null,
                "Updated walk."
        );

        // mock the profile service to return the current athlete's profile
        when(profileService.getCurrentProfile()).thenReturn(currentProfile);

        // mock the workout log repository to return the existing log when queried by its ID
        when(logRepository.findById(existing.id())).thenReturn(Optional.of(existing));

        // mock the workout log repository to return the updated log when saving the changes
        when(logRepository.save(any(WorkoutLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // call the service method to update the existing workout log with the new metrics
        WorkoutLog updated = service.updateLog(existing.id(), request);

        // verify that the updated log matches the expected values after applying the changes
        assertEquals(
                new WorkoutLog(
                        existing.id(),
                        existing.athleteProfileId(),
                        existing.plannedWorkoutId(),
                        startDate.plusDays(1),
                        2.0,
                        DistanceUnit.KILOMETERS,
                        32,
                        null,
                        null,
                        null,
                        "Updated walk."
                ),
                updated
        );

        // verify that the repository's save method was called with the updated log
        verify(logRepository).save(updated);
    }

    @Test
    void rejectsReadingOrChangingAnotherAthletesLog() {
        // create a dummy workout log owned by a different athlete
        WorkoutLog otherLog = logFor(UUID.randomUUID());

        // create a dummy request to update the other athlete's log
        UpdateWorkoutLogRequest request = new UpdateWorkoutLogRequest(
                startDate,
                null,
                null,
                null,
                null,
                null,
                null,
                "Unauthorized edit."
        );

        // mock the profile service to return the current athlete's profile
        when(profileService.getCurrentProfile()).thenReturn(currentProfile);

        // mock the workout log repository to return the other athlete's log when queried by its ID
        when(logRepository.findById(otherLog.id())).thenReturn(Optional.of(otherLog));

        // verify that the service throws WorkoutLogNotFoundException when trying to access or modify the other athlete's log
        assertAll(
                () -> assertThrows(WorkoutLogNotFoundException.class, () -> service.getLogById(otherLog.id())),
                () -> assertThrows(WorkoutLogNotFoundException.class, () -> service.updateLog(otherLog.id(), request)),
                () -> assertThrows(WorkoutLogNotFoundException.class, () -> service.deleteLog(otherLog.id()))
        );

        // verify that the repository methods for saving or deleting were never called for the other athlete's log
        verify(logRepository, never()).save(any());
        verify(logRepository, never()).deleteById(any());
    }

    @Test
    void deletesLogOwnedByTheCurrentAthlete() {
        // create existing dummy workout log for the current athlete
        WorkoutLog existing = logFor(currentProfile.id());

        // mock the profile service to return the current athlete's profile
        when(profileService.getCurrentProfile()).thenReturn(currentProfile);

        // mock the workout log repository to return the existing log when queried by its ID
        when(logRepository.findById(existing.id())).thenReturn(Optional.of(existing));

        // call the service method to delete the existing workout log
        service.deleteLog(existing.id());

        // verify that the repository's deleteById method was called with the correct log ID
        verify(logRepository).deleteById(existing.id());
    }

    // private helper for creating a dummy training plan with a rest day
    private TrainingPlan planWithRestDay() {
        TrainingWeek week = new TrainingWeek(1, startDate, List.of(workout));
        FitnessGoal goal = new FitnessGoal(GoalType.GENERAL_FITNESS, startDate.plusDays(6), null);

        return new TrainingPlan(
                UUID.randomUUID(),
                currentProfile.id(),
                "Base plan",
                startDate,
                startDate.plusDays(6),
                goal,
                3,
                DistanceUnit.MILES,
                List.of(week)
        );
    }

    // private helper for creating a dummy workout log
    private WorkoutLog logFor(UUID athleteId) {
        return new WorkoutLog(
                UUID.randomUUID(),
                athleteId,
                workout.id(),
                startDate,
                1.5,
                DistanceUnit.MILES,
                25,
                3200,
                150,
                95,
                "Gentle walk."
        );
    }
}