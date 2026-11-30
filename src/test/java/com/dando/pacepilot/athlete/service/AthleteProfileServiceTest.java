package com.dando.pacepilot.athlete.service;

import com.dando.pacepilot.account.api.AccountResponse;
import com.dando.pacepilot.account.service.UserAccountService;
import com.dando.pacepilot.athlete.api.CreateAthleteProfileRequest;
import com.dando.pacepilot.athlete.api.UpdateAthleteProfileRequest;
import com.dando.pacepilot.athlete.domain.AthleteProfile;
import com.dando.pacepilot.athlete.domain.ExperienceLevel;
import com.dando.pacepilot.athlete.domain.Gender;
import com.dando.pacepilot.athlete.exception.AthleteProfileNotFoundException;
import com.dando.pacepilot.athlete.persistence.AthleteProfileRepository;
import com.dando.pacepilot.shared.domain.WeightUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AthleteProfileServiceTest {

    @Mock
    private AthleteProfileRepository profileRepository;

    @Mock
    private UserAccountService accountService;

    private AthleteProfileService service;

    private final UUID accountId = UUID.randomUUID();

    private final CreateAthleteProfileRequest createRequest =
            new CreateAthleteProfileRequest(
                    "Alex Runner",
                    LocalDate.of(1995, 5, 20),
                    70.0,
                    WeightUnit.KILOGRAMS,
                    Gender.FEMALE,
                    ExperienceLevel.BEGINNER
            );

    private final UpdateAthleteProfileRequest updateRequest =
            new UpdateAthleteProfileRequest(
                    "Alex Updated",
                    LocalDate.of(1994, 4, 18),
                    160.0,
                    WeightUnit.POUNDS,
                    Gender.NON_BINARY,
                    ExperienceLevel.INTERMEDIATE
            );

    private final AthleteProfile existingProfile = new AthleteProfile(
            UUID.randomUUID(),
            createRequest.displayName(),
            createRequest.birthDate(),
            createRequest.weight(),
            createRequest.weightUnit(),
            createRequest.gender(),
            createRequest.experienceLevel()
    );

    @BeforeEach
    void setUp() {
        service = new AthleteProfileService(profileRepository, accountService);

        when(accountService.getCurrentAccount()).thenReturn(new AccountResponse(accountId, "runner@example.com", Instant.EPOCH));
    }

    // checks that creating a profile copies the requested data and saves it for the signed-in account
    @Test
    void createsProfileForTheSignedInAccount() {
        // check that account does not already have a profile, allowing creation to proceed
        when(profileRepository.findByOwnerAccountId(accountId)).thenReturn(Optional.empty());

        // returns the profile passed to save
        when(profileRepository.save(any(AthleteProfile.class), eq(accountId))).thenAnswer(invocation -> invocation.getArgument(0));

        // create the athlete profile and return the saved athlete profile
        AthleteProfile created = service.createProfile(createRequest);

        assertNotNull(created);
        assertAll(
                () -> assertNotNull(created.id()),
                () -> assertEquals(createRequest.displayName(), created.displayName()),
                () -> assertEquals(createRequest.birthDate(), created.birthDate()),
                () -> assertEquals(createRequest.weight(), created.weight()),
                () -> assertEquals(createRequest.weightUnit(), created.weightUnit()),
                () -> assertEquals(createRequest.gender(), created.gender()),
                () -> assertEquals(createRequest.experienceLevel(), created.experienceLevel())
        );

        // checks that the repository received one matching save call with the correct arguments
        verify(profileRepository).save(created, accountId);
    }

    // checks that an account cannot create a second profile
    @Test
    void rejectsASecondProfileForTheSameAccount() {
        when(profileRepository.findByOwnerAccountId(accountId)).thenReturn(Optional.of(existingProfile));

        ResponseStatusException exception = assertThrows(ResponseStatusException.class, () -> service.createProfile(createRequest));

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());

        // check that repository never attempts to save a second profile
        verify(profileRepository, never()).save(any(), any());
    }

    // checks that an updated profile's ID number does not change when the profile is updated
    @Test
    void updatesAnOwnedProfileWithoutChangingItsId() {
        when(profileRepository.findByIdAndOwnerAccountId(existingProfile.id(), accountId)).thenReturn(Optional.of(existingProfile));

        when(profileRepository.save(any(AthleteProfile.class), eq(accountId))).thenAnswer(invocation -> invocation.getArgument(0));

        AthleteProfile updated = service.updateProfile(existingProfile.id(), updateRequest);

        assertNotNull(updated);

        // checks that all the profile updates are present without changing the profile ID
        assertAll(
                () -> assertEquals(existingProfile.id(), updated.id()),
                () -> assertEquals(updateRequest.displayName(), updated.displayName()),
                () -> assertEquals(updateRequest.birthDate(), updated.birthDate()),
                () -> assertEquals(updateRequest.weight(), updated.weight()),
                () -> assertEquals(updateRequest.weightUnit(), updated.weightUnit()),
                () -> assertEquals(updateRequest.gender(), updated.gender()),
                () -> assertEquals(updateRequest.experienceLevel(), updated.experienceLevel())
        );

        // checks that the repository received one matching save call with the correct arguments
        verify(profileRepository).save(updated, accountId);
    }

    // checks that editing is rejected when no profile matches both the requested profile ID and the signed-in account ID
    @Test
    void rejectsEditingAProfileNotFoundForTheSignedInAccount() {
        UUID unownedProfileId = UUID.randomUUID();

        // return no result when trying to find unowned profile ID associated with the signed-in account ID
        when(profileRepository.findByIdAndOwnerAccountId(unownedProfileId, accountId)).thenReturn(Optional.empty());

        // checks that exception is thrown when sending an update request
        assertThrows(AthleteProfileNotFoundException.class, () -> service.updateProfile(unownedProfileId, updateRequest));

        // check that repository tried to find unowned profile ID when signed-in as the account ID
        verify(profileRepository).findByIdAndOwnerAccountId(unownedProfileId, accountId);

        // check that repository never attempts to update a profile
        verify(profileRepository, never()).save(any(), any());
    }
}