package com.serviceflow.mcpprobe;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/probe")
public class McpProbeController {

	private final McpProbeService probeService;

	public McpProbeController(McpProbeService probeService) {
		this.probeService = probeService;
	}

	@GetMapping("/mcp")
	public McpProbeResponse probe(@RequestParam(defaultValue = "probe") String message) {
		return probeService.probe(message);
	}

	@ExceptionHandler({ McpProbeException.class, IllegalArgumentException.class })
	public ResponseEntity<Map<String, Object>> handleProbeFailure(Exception ex) {
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
				.body(Map.of("ok", false, "error", String.valueOf(ex.getMessage())));
	}

}
