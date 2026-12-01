package com.dando.pacepilot.assistant.service;

import com.dando.pacepilot.assistant.domain.TrainingAnswer;
import com.dando.pacepilot.assistant.domain.TrainingAnswerSource;
import com.dando.pacepilot.athlete.domain.AthleteProfile;
import com.dando.pacepilot.athlete.domain.ExperienceLevel;
import com.dando.pacepilot.athlete.service.AthleteProfileService;
import com.dando.pacepilot.ai.generation.TextGenerationProvider;
import com.dando.pacepilot.knowledge.domain.TrainingChunk;
import com.dando.pacepilot.ai.retrieval.SemanticRetriever;
import com.dando.pacepilot.ai.retrieval.SemanticSearchResult;
import com.dando.pacepilot.shared.domain.DistanceUnit;
import com.dando.pacepilot.trainingplan.domain.FitnessGoal;
import com.dando.pacepilot.trainingplan.domain.GoalType;
import com.dando.pacepilot.trainingplan.domain.PlannedWorkout;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.domain.TrainingWeek;
import com.dando.pacepilot.trainingplan.domain.WorkoutType;
import com.dando.pacepilot.trainingplan.service.TrainingPlanService;
import com.dando.pacepilot.workoutlog.domain.WorkoutLog;
import com.dando.pacepilot.workoutlog.service.WorkoutLogService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TrainingAssistantServiceTest {

    private static final UUID ATHLETE_ID = UUID.randomUUID();
    private static final UUID PLAN_ID = UUID.randomUUID();
    private static final UUID WORKOUT_ID = UUID.randomUUID();
    private static final LocalDate START_DATE = LocalDate.of(2026, 1, 5);

    @Mock
    private AthleteProfileService profileService;

    @Mock
    private TrainingPlanService planService;

    @Mock
    private WorkoutLogService workoutLogService;

    @Mock
    private SemanticRetriever semanticRetriever;

    @Mock
    private TextGenerationProvider generationProvider;

    private TrainingAssistantService service;

    @BeforeEach
    void setUp() {
        service = new TrainingAssistantService(
                profileService,
                planService,
                workoutLogService,
                semanticRetriever,
                generationProvider,
                new TrainingAssistantPromptBuilder()
        );
    }

    @Test
    void answersUsingAthletePlanLogsAndNumberedTrainingSources() {
        String question = "How should I approach my next easy run?";
        TrainingPlan plan = planFor(ATHLETE_ID);

        SemanticSearchResult first = passage(
                "easy-running",
                "Easy running",
                "Keep easy runs conversational.",
                0.92
        );

        SemanticSearchResult second = passage(
                "recovery",
                "Recovery",
                "Allow recovery between harder sessions.",
                0.84
        );

        // Set up a dummy athlete profile for the test athlete
        givenProfile();

        // Set up a dummy training plan for the test athlete
        when(planService.getPlanById(PLAN_ID)).thenReturn(plan);

        // Set up a dummy workout log for the test athlete
        when(workoutLogService.findLogsForPlan(plan)).thenReturn(List.of(completedWorkout()));

        // Set up dummy semantic search results for the question
        when(semanticRetriever.search(eq(question), anyInt())).thenReturn(List.of(first, second));

        // Set up a dummy response from the text generation provider
        when(generationProvider.generate(anyString(), anyString())).thenReturn("Keep the run conversational [1] and allow recovery [2].");

        // Call the service method to get an answer for the question
        TrainingAnswer answer = service.ask(ATHLETE_ID, question, PLAN_ID);

        // Verify that the answer contains the expected question, answer text, and sources
        assertEquals(question, answer.question());

        // Verify that the answer text matches the expected response from the text generation provider
        assertEquals("Keep the run conversational [1] and allow recovery [2].", answer.answer());

        // Verify that the answer sources match the expected training answer sources
        assertEquals(
                List.of(
                        new TrainingAnswerSource(
                                1,
                                "easy-running",
                                "Running guide",
                                "Easy running",
                                "running-guide.md",
                                "Keep easy runs conversational.",
                                0.92
                        ),
                        new TrainingAnswerSource(
                                2,
                                "recovery",
                                "Running guide",
                                "Recovery",
                                "running-guide.md",
                                "Allow recovery between harder sessions.",
                                0.84
                        )
                ),
                answer.sources()
        );

        // Verify that the user message sent to the text generation provider contains the expected information
        String prompt = capturedUserMessage();

        // Verify that the prompt contains the expected athlete profile and training plan information
        assertTrue(prompt.contains("Display name: Test Runner"));
        assertTrue(prompt.contains("Plan name: Beginner 5K"));
        assertTrue(prompt.contains("Planned distance: 5.0 MILES"));
        assertTrue(prompt.contains("Actual distance: 2.0 MILES"));
        assertTrue(prompt.contains("Athlete notes: Comfortable effort."));

        // Verify that the prompt contains the expected training sources
        assertTrue(prompt.contains("[1]\nDocument: Running guide\nSection: Easy running"));
        assertTrue(prompt.contains("[2]\nDocument: Running guide\nSection: Recovery"));

        // Verify that the prompt contains the expected training advice
        assertTrue(prompt.contains("Keep easy runs conversational."));
        assertTrue(prompt.contains("Allow recovery between harder sessions."));

        // Verify that the prompt contains the expected question
        assertTrue(prompt.contains(question));
    }

    @Test
    void answersFromRecordedPlanDataWhenNoTrainingPassagesAreRetrieved() {
        String question = "How many miles have I recorded in this plan?";
        TrainingPlan plan = planFor(ATHLETE_ID);

        givenProfile();

        // Set up a dummy training plan for the test athlete
        when(planService.getPlanById(PLAN_ID)).thenReturn(plan);

        // Set up a dummy workout log for the test athlete
        when(workoutLogService.findLogsForPlan(plan)).thenReturn(List.of(completedWorkout()));

        // Set up dummy semantic search results for the question (no passages retrieved)
        when(semanticRetriever.search(eq(question), anyInt())).thenReturn(List.of());

        // Set up a dummy response from the text generation provider
        when(generationProvider.generate(anyString(), anyString())).thenReturn("You have recorded 2.00 miles in this plan.");

        // Call the service method to get an answer for the question
        TrainingAnswer answer = service.ask(ATHLETE_ID, question, PLAN_ID);

        // Verify that the answer contains the expected question, answer text, and sources
        assertEquals("You have recorded 2.00 miles in this plan.", answer.answer());

        // Verify that the answer sources are empty since no training passages were retrieved
        assertTrue(answer.sources().isEmpty());

        // Verify that the user message sent to the text generation provider contains the expected information
        String prompt = capturedUserMessage();

        // Verify that the prompt contains the expected athlete profile and training plan information
        assertTrue(prompt.contains("No training knowledge passages were retrieved."));
        assertTrue(prompt.contains("Recorded distance in miles: 2.00 MILES"));
        assertTrue(prompt.contains("Recorded duration: 25 minutes (from 1 logs)"));
    }

    @Test
    void answersWithoutLoadingAPlanOrWorkoutLogsWhenNoPlanIsSelected() {
        String question = "What is an easy run?";

        // Set up a dummy semantic search result for the question
        SemanticSearchResult result = passage(
                "easy-running",
                "Easy running",
                "Keep easy runs conversational.",
                0.92
        );

        givenProfile();

        // Set up dummy semantic search results for the question
        when(semanticRetriever.search(eq(question), anyInt())).thenReturn(List.of(result));

        // Set up a dummy response from the text generation provider
        when(generationProvider.generate(anyString(), anyString())).thenReturn("An easy run uses a conversational effort [1].");

        // Call the service method to get an answer for the question without selecting a training plan
        TrainingAnswer answer = service.ask(ATHLETE_ID, question, null);

        // Verify that the answer contains the expected question, answer text, and sources
        assertEquals("An easy run uses a conversational effort [1].", answer.answer());

        // Verify that the answer sources match the expected training answer source
        assertEquals(1, answer.sources().size());

        // Verify that the answer source matches the expected training answer source
        assertTrue(capturedUserMessage().contains("No training plan selected."));

        // Verify that the service did not attempt to load a training plan or workout logs since no plan was selected
        verifyNoInteractions(planService, workoutLogService);
    }

    @Test
    void rejectsASelectedPlanThatBelongsToAnotherAthlete() {
        givenProfile();

        // Set up a dummy training plan that belongs to a different athlete
        when(planService.getPlanById(PLAN_ID)).thenReturn(planFor(UUID.randomUUID()));

        // Verify that the service throws an exception when trying to ask a question with a plan that belongs to another athlete
        assertThrows(IllegalArgumentException.class, () -> service.ask(ATHLETE_ID, "How is my training going?", PLAN_ID));

        // Verify that the service did not attempt to load workout logs or perform semantic retrieval or text generation
        verifyNoInteractions(workoutLogService, semanticRetriever, generationProvider);
    }

    // private helper to set up a dummy profile for the test athlete
    private void givenProfile() {
        AthleteProfile profile = new AthleteProfile(
                ATHLETE_ID,
                "Test Runner",
                null,
                null,
                null,
                null,
                ExperienceLevel.BEGINNER
        );

        when(profileService.getProfileById(ATHLETE_ID)).thenReturn(profile);
    }

    // private helper to create a dummy training plan for the test athlete
    private TrainingPlan planFor(UUID athleteId) {
        PlannedWorkout workout = new PlannedWorkout(
                WORKOUT_ID,
                START_DATE,
                WorkoutType.EASY_RUN,
                "Easy Run",
                5.0,
                DistanceUnit.MILES,
                null,
                "Keep a conversational effort."
        );

        TrainingWeek week = new TrainingWeek(
                1,
                START_DATE,
                List.of(workout)
        );

        return new TrainingPlan(
                PLAN_ID,
                athleteId,
                "Beginner 5K",
                START_DATE,
                START_DATE,
                new FitnessGoal(GoalType.FIVE_K, START_DATE, null),
                1,
                DistanceUnit.MILES,
                List.of(week)
        );
    }

    // private helper to create a dummy workout log for the test athlete
    private WorkoutLog completedWorkout() {
        return new WorkoutLog(
                UUID.randomUUID(),
                ATHLETE_ID,
                WORKOUT_ID,
                START_DATE,
                2.0,
                DistanceUnit.MILES,
                25,
                null,
                null,
                null,
                "Comfortable effort."
        );
    }

    // private helper to create a dummy semantic search result
    private SemanticSearchResult passage(String id, String section, String content, double similarity) {
        TrainingChunk chunk = new TrainingChunk(
                id,
                "running-guide",
                "Running guide",
                "running-guide.md",
                section,
                1,
                content
        );

        return new SemanticSearchResult(chunk, similarity);
    }

    // private helper to capture the user message sent to the text generation provider
    private String capturedUserMessage() {
        ArgumentCaptor<String> userMessage = ArgumentCaptor.forClass(String.class);

        verify(generationProvider).generate(anyString(), userMessage.capture());

        return userMessage.getValue();
    }
}