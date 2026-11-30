package ru.ifmo.is.backend.dto.pass;

import ru.ifmo.is.backend.entitiy.enums.ChamberStatus;

public record AccessChamberView(Long id, String code, String name, ChamberStatus status) {}
