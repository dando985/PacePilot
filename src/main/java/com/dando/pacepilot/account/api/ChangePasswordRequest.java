package com.dando.pacepilot.account.api;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.nio.charset.StandardCharsets;

public record ChangePasswordRequest(

        @NotBlank(message = "Current password is required.")
        @Size(max = 72, message = "Current password cannot exceed 72 characters.")
        @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
        String currentPassword,

        @NotBlank(message = "New password is required.")
        @Size(min = 6, max = 72, message = "New password must contain between 6 and 72 characters.")
        @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
        String newPassword

) {

    @AssertTrue(message = "New password cannot exceed 72 bytes when encoded as UTF-8.")
    @JsonIgnore
    public boolean isNewPasswordWithinByteLimit() {
        return newPassword == null ||
                (newPassword.length() <= 72 && newPassword.getBytes(StandardCharsets.UTF_8).length <= 72);
    }

    @Override
    public String toString() {
        return "ChangePasswordRequest[currentPassword=[REDACTED], newPassword=[REDACTED]]";
    }
}