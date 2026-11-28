package com.dando.pacepilot.account.api;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DeleteAccountRequest(

        @NotBlank(message = "Current password is required.")
        @Size(max = 72, message = "Current password cannot exceed 72 characters.")
        @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
        String currentPassword

) {

    @Override
    public String toString() {
        return "DeleteAccountRequest[currentPassword=[REDACTED]]";
    }
}