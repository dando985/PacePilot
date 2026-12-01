package com.dando.pacepilot.trainingplan.generation;

import com.dando.pacepilot.ai.generation.StructuredGenerationProvider;
import com.dando.pacepilot.ai.generation.exception.TextGenerationException;
import com.dando.pacepilot.ai.retrieval.SemanticRetriever;
import com.dando.pacepilot.ai.retrieval.SemanticSearchResult;
import com.dando.pacepilot.athlete.domain.AthleteProfile;
import com.dando.pacepilot.athlete.domain.ExperienceLevel;
import com.dando.pacepilot.athlete.domain.Gender;
import com.dando.pacepilot.athlete.service.AthleteProfileService;
import com.dando.pacepilot.knowledge.domain.TrainingChunk;
import com.dando.pacepilot.shared.domain.DistanceUnit;
import com.dando.pacepilot.shared.domain.WeightUnit;
import com.dando.pacepilot.trainingplan.api.CreateFitnessGoalRequest;
import com.dando.pacepilot.trainingplan.api.GenerateTrainingPlanRequest;
import com.dando.pacepilot.trainingplan.domain.GoalType;
import com.dando.pacepilot.trainingplan.domain.PlannedWorkout;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.domain.TrainingWeek;
import com.dando.pacepilot.trainingplan.domain.WorkoutType;
import com.dando.pacepilot.trainingplan.persistence.TrainingPlanRepository;
import com.dando.pacepilot.trainingplan.service.TrainingPlanService;
import com.dando.pacepilot.workoutlog.service.WorkoutLogService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TrainingPlanGenerationServiceTest {

    private static final String EASY_RUN = """
            {
              "type": "EASY_RUN",
              "targetKind": "DURATION_MINUTES",
              "targetValue": 30,
              "coachingComment": ""
            }
            """;

    private static final String LONG_RUN = """
            {
              "type": "LONG_RUN",
              "targetKind": "DISTANCE_METERS",
              "targetValue": 5000,
              "coachingComment": ""
            }
            """;

    @Mock
    private AthleteProfileService profileService;

    @Mock
    private SemanticRetriever semanticRetriever;

    @Mock
    private StructuredGenerationProvider generationProvider;

    @Mock
    private TrainingPlanRepository planRepository;

    @Mock
    private WorkoutLogService workoutLogService;

    private TrainingPlanGenerationService service;

    private final LocalDate startDate = LocalDate.now().plusDays(1);

    private final AthleteProfile profile = new AthleteProfile(
            UUID.randomUUID(),
            "Alex Runner",
            LocalDate.of(1995, 5, 20),
            70.0,
            WeightUnit.KILOGRAMS,
            Gender.FEMALE,
            ExperienceLevel.INTERMEDIATE
    );

    @BeforeEach
    void setUp() {
        JsonMapper mapper = JsonMapper.builder().build();

        TrainingPlanService planService = new TrainingPlanService(planRepository, profileService);

        service = new TrainingPlanGenerationService(
                profileService,
                semanticRetriever,
                generationProvider,
                new TrainingPlanJsonSchema(),
                new TrainingPlanGenerationPromptBuilder(mapper),
                new TrainingPlanGenerationParser(mapper),
                planService,
                workoutLogService
        );
    }

    @Test
    void buildsACompleteScheduleIncludingAPartialFinalWeek() {
        // create a 10-day plan with 3 training days per week, which will result in 2 full weeks and a partial final week
        GenerateTrainingPlanRequest request = requestFor(10, 3);

        // set up the necessary context for training plan generation, including the athlete profile and relevant training knowledge
        givenTrainingContext();

        // mock the generation provider to return a response containing a sequence of workouts for the plan
        when(generationProvider.generate(anyString(), anyString(), anyMap())).thenReturn(response(EASY_RUN, LONG_RUN, EASY_RUN, EASY_RUN, EASY_RUN));

        // mock the plan repository to return the saved plan when saving any TrainingPlan object
        when(planRepository.save(any(TrainingPlan.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // call the service method to generate a training plan for the athlete profile with the specified request
        TrainingPlan plan = service.generatePlan(profile.id(), request);

        // extract all workouts from the generated plan, including both active workouts and rest days
        List<PlannedWorkout> workouts = plan.weeks().stream().flatMap(week -> week.workouts().stream()).toList();

        // filter out the rest days to get only the active workouts for further assertions
        List<PlannedWorkout> activeWorkouts = workouts.stream().filter(workout -> workout.type() != WorkoutType.REST).toList();

        // assert that the generated plan has the expected properties, including athlete profile ID, name, start and
        // end dates, goal type and target date, available training days per week, distance unit, week numbers, week
        // start dates, scheduled workout dates, and the number of active workouts per week
        assertAll(
                () -> assertEquals(profile.id(), plan.athleteProfileId()),
                () -> assertEquals(request.name(), plan.name()),
                () -> assertEquals(request.startDate(), plan.startDate()),
                () -> assertEquals(request.endDate(), plan.endDate()),
                () -> assertEquals(request.goal().type(), plan.goal().type()),
                () -> assertEquals(request.goal().targetDate(), plan.goal().targetDate()),
                () -> assertEquals(3, plan.availableTrainingDaysPerWeek()),
                () -> assertEquals(DistanceUnit.MILES, plan.distanceUnit()),
                () -> assertEquals(List.of(1, 2), plan.weeks().stream().map(TrainingWeek::weekNumber).toList()),
                () -> assertEquals(List.of(startDate, startDate.plusDays(7)), plan.weeks().stream().map(TrainingWeek::startDate).toList()),
                () -> assertEquals(IntStream.range(0, 10).mapToObj(startDate::plusDays).toList(), workouts.stream().map(PlannedWorkout::scheduledDate).toList()),
                () -> assertEquals(List.of(3L, 2L), plan.weeks().stream().map(week -> week.workouts().stream().filter(workout -> workout.type() != WorkoutType.REST).count()).toList())
        );

        PlannedWorkout easyRun = activeWorkouts.get(0);
        PlannedWorkout longRun = activeWorkouts.get(1);

        // assert that the properties of the first two active workouts (easy run and long run) match the expected values
        assertAll(
                () -> assertEquals(WorkoutType.EASY_RUN, easyRun.type()),
                () -> assertEquals("Easy Run", easyRun.title()),
                () -> assertEquals(Integer.valueOf(30), easyRun.targetDurationMinutes()),
                () -> assertNull(easyRun.targetDistance()),
                () -> assertNull(easyRun.distanceUnit()),
                () -> assertTrue(easyRun.instructions().startsWith("Easy Run: 30 minutes.")),
                () -> assertEquals(WorkoutType.LONG_RUN, longRun.type()),
                () -> assertEquals("Long Run", longRun.title()),
                () -> assertEquals(3.106856, longRun.targetDistance(), 0.000001),
                () -> assertEquals(DistanceUnit.MILES, longRun.distanceUnit()),
                () -> assertNull(longRun.targetDurationMinutes()),
                () -> assertTrue(longRun.instructions().startsWith("Long Run: 3.106856 mi."))
        );

        // verify that the rest days in the generated plan have the expected properties
        for (PlannedWorkout workout : workouts) {
            if (workout.type() == WorkoutType.REST) {
                assertAll(
                        () -> assertEquals("Rest Day", workout.title()),
                        () -> assertNull(workout.targetDistance()),
                        () -> assertNull(workout.distanceUnit()),
                        () -> assertNull(workout.targetDurationMinutes())
                );
            }
        }

        // verify that the plan repository's save method was called with the generated plan
        verify(planRepository).save(plan);
    }

    @Test
    void retriesAnInvalidResponseAndSavesTheCorrectedPlan() {
        // create a 1-day plan with 1 training day per week, which will result in a single week with one workout
        GenerateTrainingPlanRequest request = requestFor(1, 1);

        // set up the necessary context for training plan generation, including the athlete profile and relevant training knowledge
        givenTrainingContext();

        // mock the generation provider to return an invalid response on the first call and a valid response on the second call
        when(generationProvider.generate(anyString(), anyString(), anyMap())).thenReturn("{\"workouts\": []}", response(EASY_RUN));

        // mock the plan repository to return the saved plan when saving any TrainingPlan object
        when(planRepository.save(any(TrainingPlan.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // call the service method to generate a training plan for the athlete profile with the specified request
        TrainingPlan plan = service.generatePlan(profile.id(), request);

        // assert that the generated plan has the expected properties, including athlete profile ID, name, start and
        assertEquals(1, plan.weeks().get(0).workouts().size());
        assertEquals(WorkoutType.EASY_RUN, plan.weeks().get(0).workouts().get(0).type());

        // verify that the generation provider's generate method was called twice (once for the invalid response
        // and once for the valid response) and that the plan repository's save method was called with the generated plan
        verify(generationProvider, times(2)).generate(anyString(), anyString(), anyMap());
        verify(planRepository).save(plan);
    }

    @Test
    void rejectsInvalidWorkoutTargetsAfterBothAttempts() {
        // create a 1-day plan with 1 training day per week, which will result in a single week with one workout
        GenerateTrainingPlanRequest request = requestFor(1, 1);

        // set up the necessary context for training plan generation, including the athlete profile and relevant training knowledge
        givenTrainingContext();

        // define an invalid workout with a target value of 0, which is not allowed for any workout type
        String invalidWorkout = """
                {
                  "type": "EASY_RUN",
                  "targetKind": "DURATION_MINUTES",
                  "targetValue": 0,
                  "coachingComment": ""
                }
                """;

        // mock the generation provider to return the invalid workout response on both attempts
        when(generationProvider.generate(anyString(), anyString(), anyMap())).thenReturn(response(invalidWorkout));

        // assert that the service throws a TextGenerationException when trying to generate a plan with invalid workout targets
        assertThrows(TextGenerationException.class, () -> service.generatePlan(profile.id(), request));

        // verify that the generation provider's generate method was called twice (once for each invalid response)
        // and that the plan repository's save method was never called
        verify(generationProvider, times(2)).generate(anyString(), anyString(), anyMap());
        verify(planRepository, never()).save(any());
    }

    @Test
    void rejectsGenerationWhenNoTrainingKnowledgeIsRetrieved() {
        // create a 1-day plan with 1 training day per week, which will result in a single week with one workout
        GenerateTrainingPlanRequest request = requestFor(1, 1);

        // mock the profile service to return the athlete profile when queried by its ID
        when(profileService.getProfileById(profile.id())).thenReturn(profile);

        // mock the semantic retriever to return an empty list, simulating a scenario where no relevant training knowledge is retrieved
        when(semanticRetriever.search(anyString(), anyInt())).thenReturn(List.of());

        // assert that the service throws a TextGenerationException when trying to generate a plan without any training knowledge
        assertThrows(TextGenerationException.class, () -> service.generatePlan(profile.id(), request));

        // verify that the generation provider and plan repository were never called since the generation process was rejected early
        verifyNoInteractions(generationProvider, planRepository);
    }

    // private helper to set up the necessary context for training plan generation, including the athlete profile and relevant training knowledge
    private void givenTrainingContext() {

        // create a dummy training chunk representing relevant training knowledge for the athlete
        TrainingChunk chunk = new TrainingChunk(
                "chunk-1",
                "document-1",
                "Running guidance",
                "knowledge/running.md",
                "Training",
                1,
                "Build training gradually and include recovery days."
        );

        // mock the profile service to return the athlete profile when queried by its ID
        when(profileService.getProfileById(profile.id())).thenReturn(profile);

        // mock the semantic retriever to return a list containing the dummy training chunk with a similarity score of 0.9 when queried with any string and any integer
        when(semanticRetriever.search(anyString(), anyInt())).thenReturn(List.of(new SemanticSearchResult(chunk, 0.9)));

        // mock the workout log service to return an empty list of logs for the athlete between any two dates
        when(workoutLogService.findLogsForAthleteBetween(eq(profile.id()), any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
    }

    // private helper to create a GenerateTrainingPlanRequest with the specified number of days and training days per week
    private GenerateTrainingPlanRequest requestFor(int days, int trainingDaysPerWeek) {
        LocalDate endDate = startDate.plusDays(days - 1);

        return new GenerateTrainingPlanRequest(
                "Base plan",
                startDate,
                endDate,
                new CreateFitnessGoalRequest(GoalType.GENERAL_FITNESS, endDate, null),
                trainingDaysPerWeek,
                DistanceUnit.MILES
        );
    }

    // private helper to create a JSON response string representing a list of workouts, formatted as a JSON array
    private String response(String... workouts) {
        return "{\"workouts\": [%s]}".formatted(String.join(",", workouts));
    }
}