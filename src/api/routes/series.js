import { Router } from "express";

import { ApiError } from "../errors.js";

import {
    getSeriesDetails,
} from "../queries/series.js";

import {
    getSeriesSeasons,
    getSeasonDetails,
} from "../queries/seasons.js";

const router = Router();

function validateImdbId(value) {
    if (
        typeof value !== "string" ||
        !/^tt[0-9]{7,20}$/.test(value)
    ) {
        throw new ApiError(
            400,
            "INVALID_IMDB_ID",
            "Invalid IMDb identifier."
        );
    }

    return value;
}

function validateSeasonNumber(value) {
    if (
        typeof value !== "string" ||
        !/^[1-9][0-9]*$/.test(value)
    ) {
        throw new ApiError(
            400,
            "INVALID_SEASON_NUMBER",
            "Invalid season number."
        );
    }

    const number = Number(value);

    if (
        !Number.isSafeInteger(number) ||
        number > 2147483647
    ) {
        throw new ApiError(
            400,
            "INVALID_SEASON_NUMBER",
            "Invalid season number."
        );
    }

    return number;
}

function seriesNotFound() {
    return new ApiError(
        404,
        "SERIES_NOT_FOUND",
        "Series not found."
    );
}

router.get("/:imdbId", async (req, res) => {
    const imdbId = validateImdbId(req.params.imdbId);

    const result = await getSeriesDetails(imdbId);

    if (!result) {
        throw seriesNotFound();
    }

    return res.status(200).json(result);
});

router.get("/:imdbId/seasons", async (req, res) => {
    const imdbId = validateImdbId(req.params.imdbId);

    const result = await getSeriesSeasons(imdbId);

    if (!result) {
        throw seriesNotFound();
    }

    return res.status(200).json(result);
});

router.get("/:imdbId/seasons/:seasonNumber", async (req, res) => {
    const imdbId = validateImdbId(req.params.imdbId);

    const seasonNumber = validateSeasonNumber(
        req.params.seasonNumber
    );

    const result = await getSeasonDetails(
        imdbId,
        seasonNumber
    );

    if (!result) {
        throw new ApiError(
            404,
            "SEASON_NOT_FOUND",
            "Season not found or metadata unavailable."
        );
    }

    return res.status(200).json(result);
});

export default router;