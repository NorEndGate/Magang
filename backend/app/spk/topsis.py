from collections.abc import Mapping
from dataclasses import dataclass
from math import isfinite, sqrt


CRITERIA = ("urgency", "workdays_to_deadline", "max_estimated_days")
BENEFIT_CRITERIA = frozenset(("urgency", "max_estimated_days"))
COST_CRITERIA = frozenset(("workdays_to_deadline",))


@dataclass(frozen=True)
class TicketCriteria:
    urgency: float
    workdays_to_deadline: float
    max_estimated_days: float

    def values(self) -> dict[str, float]:
        return {
            "urgency": float(self.urgency),
            "workdays_to_deadline": float(self.workdays_to_deadline),
            "max_estimated_days": float(self.max_estimated_days),
        }


@dataclass(frozen=True)
class TicketRank:
    ticket_id: str
    score: float
    rank: int


@dataclass(frozen=True)
class TicketTopsisDetail:
    """Rincian hasil TOPSIS per tiket untuk audit & perbandingan hitungan manual (D39, D72)."""

    ticket_id: str
    raw_criteria: dict[str, float]
    normalized_values: dict[str, float]
    weighted_values: dict[str, float]
    distance_best: float
    distance_worst: float
    score: float
    rank: int
    recommended_priority: str


@dataclass(frozen=True)
class TopsisCalculationResult:
    """Hasil lengkap TOPSIS satu antrean termasuk matriks & solusi ideal."""

    criteria_directions: dict[str, str]
    raw_weights: dict[str, float]
    normalized_weights: dict[str, float]
    denominators: dict[str, float]
    ideal_best: dict[str, float]
    ideal_worst: dict[str, float]
    threshold_medium: float
    threshold_high: float
    items: list[TicketTopsisDetail]


def map_score_to_priority(
    score: float,
    *,
    threshold_medium: float = 0.40,
    threshold_high: float = 0.70,
) -> str:
    """Petakan skor TOPSIS [0, 1] ke label prioritas Low / Medium / High (D26, D30)."""
    if not (
        isfinite(threshold_medium)
        and isfinite(threshold_high)
        and 0.0 < threshold_medium < threshold_high < 1.0
    ):
        raise ValueError(
            "thresholds must satisfy 0 < threshold_medium < threshold_high < 1"
        )
    if not isfinite(score):
        raise ValueError("score must be a finite number")

    if score >= threshold_high:
        return "high"
    if score >= threshold_medium:
        return "medium"
    return "low"


def _validate_weights(weights: Mapping[str, float]) -> tuple[dict[str, float], dict[str, float]]:
    if set(weights) != set(CRITERIA):
        raise ValueError(f"weights must define exactly: {', '.join(CRITERIA)}")

    numeric_weights = {name: float(weights[name]) for name in CRITERIA}
    if any(not isfinite(weight) or weight < 0 for weight in numeric_weights.values()):
        raise ValueError("weights must be finite, non-negative numbers")

    weight_total = sum(numeric_weights.values())
    if weight_total == 0:
        raise ValueError("at least one weight must be greater than zero")

    normalized_weights = {
        name: weight / weight_total for name, weight in numeric_weights.items()
    }
    return numeric_weights, normalized_weights


def rank_tickets_detailed(
    tickets: Mapping[str, TicketCriteria],
    weights: Mapping[str, float],
    *,
    threshold_medium: float = 0.40,
    threshold_high: float = 0.70,
) -> TopsisCalculationResult:
    """Jalankan metode TOPSIS normalisasi vektor secara penuh beserta langkah antara.

    Kriteria:
    - `urgency` (benefit): makin tinggi urgensi, makin prioritas.
    - `workdays_to_deadline` (cost): makin sedikit sisa hari kerja, makin prioritas.
    - `max_estimated_days` (benefit): makin lama estimasi maksimum (D44), makin prioritas.
    """
    raw_weights, normalized_weights = _validate_weights(weights)
    if not (
        isfinite(threshold_medium)
        and isfinite(threshold_high)
        and 0.0 < threshold_medium < threshold_high < 1.0
    ):
        raise ValueError(
            "thresholds must satisfy 0 < threshold_medium < threshold_high < 1"
        )

    if any(not ticket_id for ticket_id in tickets):
        raise ValueError("ticket IDs must not be empty")

    values = {ticket_id: ticket.values() for ticket_id, ticket in tickets.items()}
    for ticket_id, criteria in values.items():
        if any(not isfinite(value) or value < 0 for value in criteria.values()):
            raise ValueError(
                f"criteria for ticket {ticket_id!r} must be finite and non-negative"
            )

    directions = {
        name: ("benefit" if name in BENEFIT_CRITERIA else "cost") for name in CRITERIA
    }

    if not values:
        return TopsisCalculationResult(
            criteria_directions=directions,
            raw_weights=raw_weights,
            normalized_weights=normalized_weights,
            denominators={name: 0.0 for name in CRITERIA},
            ideal_best={name: 0.0 for name in CRITERIA},
            ideal_worst={name: 0.0 for name in CRITERIA},
            threshold_medium=threshold_medium,
            threshold_high=threshold_high,
            items=[],
        )

    # Langkah 1 & 2: Pembagi normalisasi vektor D_j = sqrt(sum(X_ij^2))
    denominators: dict[str, float] = {}
    normalized_matrix: dict[str, dict[str, float]] = {
        ticket_id: {} for ticket_id in values
    }
    weighted_matrix: dict[str, dict[str, float]] = {
        ticket_id: {} for ticket_id in values
    }
    for criterion in CRITERIA:
        denominator = sqrt(sum(row[criterion] ** 2 for row in values.values()))
        denominators[criterion] = denominator
        for ticket_id, row in values.items():
            r_ij = row[criterion] / denominator if denominator else 0.0
            normalized_matrix[ticket_id][criterion] = r_ij
            weighted_matrix[ticket_id][criterion] = r_ij * normalized_weights[criterion]

    # Langkah 3: Solusi ideal positif (A+) dan ideal negatif (A-)
    ideal_best: dict[str, float] = {}
    ideal_worst: dict[str, float] = {}
    for criterion in CRITERIA:
        components = [row[criterion] for row in weighted_matrix.values()]
        if criterion in BENEFIT_CRITERIA:
            ideal_best[criterion] = max(components)
            ideal_worst[criterion] = min(components)
        else:
            ideal_best[criterion] = min(components)
            ideal_worst[criterion] = max(components)

    # Langkah 4 & 5: Jarak Euclidean (D+, D-) dan skor preferensi V_i = D- / (D+ + D-)
    scored_rows: list[tuple[str, float, float, float]] = []
    for ticket_id, row in weighted_matrix.items():
        distance_best = sqrt(
            sum((row[name] - ideal_best[name]) ** 2 for name in CRITERIA)
        )
        distance_worst = sqrt(
            sum((row[name] - ideal_worst[name]) ** 2 for name in CRITERIA)
        )
        distance_total = distance_best + distance_worst
        score = distance_worst / distance_total if distance_total else 0.5
        scored_rows.append((ticket_id, distance_best, distance_worst, score))

    # Urutkan skor tertinggi dulu; tie-break deterministik pakai ticket_id
    scored_rows.sort(key=lambda item: (-item[3], item[0]))

    items = [
        TicketTopsisDetail(
            ticket_id=ticket_id,
            raw_criteria=values[ticket_id],
            normalized_values=normalized_matrix[ticket_id],
            weighted_values=weighted_matrix[ticket_id],
            distance_best=distance_best,
            distance_worst=distance_worst,
            score=score,
            rank=index,
            recommended_priority=map_score_to_priority(
                score,
                threshold_medium=threshold_medium,
                threshold_high=threshold_high,
            ),
        )
        for index, (ticket_id, distance_best, distance_worst, score) in enumerate(
            scored_rows, start=1
        )
    ]

    return TopsisCalculationResult(
        criteria_directions=directions,
        raw_weights=raw_weights,
        normalized_weights=normalized_weights,
        denominators=denominators,
        ideal_best=ideal_best,
        ideal_worst=ideal_worst,
        threshold_medium=threshold_medium,
        threshold_high=threshold_high,
        items=items,
    )


def rank_tickets(
    tickets: Mapping[str, TicketCriteria],
    weights: Mapping[str, float],
) -> list[TicketRank]:
    """Rank the supplied ticket queue using vector-normalized TOPSIS."""
    detailed = rank_tickets_detailed(tickets, weights)
    return [
        TicketRank(ticket_id=item.ticket_id, score=item.score, rank=item.rank)
        for item in detailed.items
    ]
