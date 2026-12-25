package com.serviceflow.ticket;

public enum TicketStatus {
	OPEN,
	IN_PROGRESS,
	RESOLVED,
	CLOSED;

	public boolean canTransitionTo(TicketStatus target) {
		return switch (this) {
			case OPEN -> target == IN_PROGRESS || target == RESOLVED || target == CLOSED;
			case IN_PROGRESS -> target == RESOLVED || target == CLOSED;
			case RESOLVED -> target == CLOSED || target == IN_PROGRESS;
			case CLOSED -> false;
		};
	}

}
