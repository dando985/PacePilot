package com.dando.pacepilot.trainingplan.service;

import com.dando.pacepilot.athlete.domain.AthleteProfile;
import com.dando.pacepilot.athlete.domain.ExperienceLevel;
import com.dando.pacepilot.athlete.domain.Gender;
import com.dando.pacepilot.athlete.service.AthleteProfileService;
import com.dando.pacepilot.shared.domain.DistanceUnit;
import com.dando.pacepilot.shared.domain.WeightUnit;
import com.dando.pacepilot.trainingplan.api.RenameTrainingPlanRequest;
import com.dando.pacepilot.trainingplan.api.UpdateTrainingPlanArchiveRequest;
import com.dando.pacepilot.trainingplan.domain.FitnessGoal;
import com.dando.pacepilot.trainingplan.domain.GoalType;
import com.dando.pacepilot.trainingplan.domain.PlannedWorkout;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.domain.TrainingWeek;
import com.dando.pacepilot.trainingplan.domain.WorkoutType;
import com.dando.pacepilot.trainingplan.exception.TrainingPlanNotFoundException;
import com.dando.pacepilot.trainingplan.persistence.TrainingPlanRepository;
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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TrainingPlanServiceTest {

    @Mock
    private TrainingPlanRepository planRepository;

    @Mock
    private AthleteProfileService profileService;

    private TrainingPlanService service;

    private final AthleteProfile currentProfile = new AthleteProfile(
            UUID.randomUUID(),
            "Alex Runner",
            LocalDate.of(1995, 5, 20),
            70.0,
            WeightUnit.KILOGRAMS,
            Gender.FEMALE,
            ExperienceLevel.BEGINNER
    );

    @BeforeEach
    void setUp() {
        service = new TrainingPlanService(planRepository, profileService);

        when(profileService.getCurrentProfile()).thenReturn(currentProfile);
    }

    @Test
    void returnsPlanOwnedByTheCurrentAthlete() {
        // create dummy training plan owned by the current athlete
        TrainingPlan plan = planFor(currentProfile.id());

        // mock the repository to return the plan when queried by its ID
        when(planRepository.findById(plan.id())).thenReturn(Optional.of(plan));

        // call the service method to retrieve the plan by its ID
        TrainingPlan result = service.getPlanById(plan.id());

        // verify that the returned plan matches the expected plan
        assertEquals(plan, result);
    }

    @Test
    void rejectsReadingOrChangingAnotherAthletesPlan() {
        // create dummy training plan owned by a different athlete
        TrainingPlan otherPlan = planFor(UUID.randomUUID());

        // mock the repository to return the other athlete's plan when queried by its ID
        when(planRepository.findById(otherPlan.id())).thenReturn(Optional.of(otherPlan));

        // verify that the service throws TrainingPlanNotFoundException when trying to access or modify the other athlete's plan
        assertAll(
                () -> assertThrows(TrainingPlanNotFoundException.class, () -> service.getPlanById(otherPlan.id())),
                () -> assertThrows(TrainingPlanNotFoundException.class, () -> service.renamePlan(otherPlan.id(), new RenameTrainingPlanRequest("New name"))),
                () -> assertThrows(TrainingPlanNotFoundException.class, () -> service.setArchived(otherPlan.id(), new UpdateTrainingPlanArchiveRequest(true))),
                () -> assertThrows(TrainingPlanNotFoundException.class, () -> service.deletePlan(otherPlan.id()))
        );

        // verify that the repository methods for renaming, archiving, or deleting were never called for the other athlete's plan
        verify(planRepository, never()).rename(any(), any());
        verify(planRepository, never()).setArchived(any(), anyBoolean());
        verify(planRepository, never()).deleteById(any());
    }

    @Test
    void deletesPlanOwnedByTheCurrentAthlete() {
        // create dummy training plan owned by the current athlete
        TrainingPlan plan = planFor(currentProfile.id());

        // mock the repository to return the plan when queried by its ID
        when(planRepository.findById(plan.id())).thenReturn(Optional.of(plan));

        // call the service method to delete the plan
        service.deletePlan(plan.id());

        // verify that the repository's deleteById method was called with the correct plan ID
        verify(planRepository).deleteById(plan.id());
    }

    // private helper to create dummy training plan for testing purposes
    private TrainingPlan planFor(UUID athleteProfileId) {
        LocalDate startDate = LocalDate.of(2026, 1, 5);

        PlannedWorkout workout = new PlannedWorkout(
                UUID.randomUUID(),
                startDate,
                WorkoutType.EASY_RUN,
                "Easy run",
                3.0,
                DistanceUnit.MILES,
                30,
                "Run at an easy effort."
        );

        // create training week containing only one workout
        TrainingWeek week = new TrainingWeek(1, startDate, List.of(workout));

        // create dummy fitness goal for the training plan
        FitnessGoal goal = new FitnessGoal(
                GoalType.GENERAL_FITNESS,
                startDate.plusDays(6),
                null
        );

        return new TrainingPlan(
                UUID.randomUUID(),
                athleteProfileId,
                "Base plan",
                startDate,
                startDate.plusDays(6),
                goal,
                3,
                DistanceUnit.MILES,
                List.of(week)
        );
    }
}