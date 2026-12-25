package com.serviceflow.ticket;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TicketStatusTest {

	@Test
	void openTicketCanMoveToInProgressResolvedOrClosed() {
		assertTrue(TicketStatus.OPEN.canTransitionTo(TicketStatus.IN_PROGRESS));
		assertTrue(TicketStatus.OPEN.canTransitionTo(TicketStatus.RESOLVED));
		assertTrue(TicketStatus.OPEN.canTransitionTo(TicketStatus.CLOSED));
	}

	@Test
	void resolvedTicketCanBeReopenedOrClosed() {
		assertTrue(TicketStatus.RESOLVED.canTransitionTo(TicketStatus.IN_PROGRESS));
		assertTrue(TicketStatus.RESOLVED.canTransitionTo(TicketStatus.CLOSED));
	}

	@Test
	void closedTicketIsTerminal() {
		assertFalse(TicketStatus.CLOSED.canTransitionTo(TicketStatus.OPEN));
		assertFalse(TicketStatus.CLOSED.canTransitionTo(TicketStatus.IN_PROGRESS));
		assertFalse(TicketStatus.CLOSED.canTransitionTo(TicketStatus.RESOLVED));
	}

	@Test
	void invalidBackwardTransitionsAreRejected() {
		assertFalse(TicketStatus.IN_PROGRESS.canTransitionTo(TicketStatus.OPEN));
		assertFalse(TicketStatus.OPEN.canTransitionTo(TicketStatus.OPEN));
	}

}
