import pytest

from app.spk.topsis import TicketCriteria, rank_tickets


WEIGHTS = {
    "urgency": 1,
    "workdays_to_deadline": 1,
    "max_estimated_days": 1,
}


def test_topsis_ranks_by_urgency_deadline_and_duration_directions() -> None:
    tickets = {
        "urgent": TicketCriteria(
            urgency=3,
            workdays_to_deadline=1,
            max_estimated_days=5,
        ),
        "routine": TicketCriteria(
            urgency=1,
            workdays_to_deadline=5,
            max_estimated_days=1,
        ),
    }

    result = rank_tickets(tickets, WEIGHTS)

    assert [item.ticket_id for item in result] == ["urgent", "routine"]
    assert result[0].score == pytest.approx(1.0)
    assert result[1].score == pytest.approx(0.0)
    assert [item.rank for item in result] == [1, 2]


def test_topsis_uses_ticket_id_for_equal_scores() -> None:
    criteria = TicketCriteria(
        urgency=2,
        workdays_to_deadline=3,
        max_estimated_days=4,
    )

    result = rank_tickets({"B-2": criteria, "A-1": criteria}, WEIGHTS)

    assert [item.ticket_id for item in result] == ["A-1", "B-2"]
    assert [item.score for item in result] == [0.5, 0.5]


def test_topsis_returns_empty_result_for_empty_queue() -> None:
    assert rank_tickets({}, WEIGHTS) == []


def test_topsis_rejects_missing_weights() -> None:
    with pytest.raises(ValueError, match="weights must define exactly"):
        rank_tickets({}, {"urgency": 1})


def test_topsis_rejects_all_zero_weights() -> None:
    with pytest.raises(ValueError, match="at least one weight"):
        rank_tickets(
            {},
            {
                "urgency": 0,
                "workdays_to_deadline": 0,
                "max_estimated_days": 0,
            },
        )


def test_topsis_rejects_negative_criteria() -> None:
    tickets = {
        "A-1": TicketCriteria(
            urgency=2,
            workdays_to_deadline=-1,
            max_estimated_days=4,
        )
    }

    with pytest.raises(ValueError, match="must be finite and non-negative"):
        rank_tickets(tickets, WEIGHTS)