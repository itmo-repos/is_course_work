package ru.ifmo.is.backend.dto.storage;

import ru.ifmo.is.backend.entitiy.enums.SessionStatus;

import java.time.LocalDate;

public record IntakePlanView(
        Long id,
        Long chamberId,
        String chamberCode,
        String chamberName,
        LocalDate plannedDate,
        SessionStatus status
) {}
