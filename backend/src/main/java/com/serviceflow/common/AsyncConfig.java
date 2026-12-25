package com.serviceflow.common;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class AsyncConfig {

	@Bean(name = "sseExecutor", destroyMethod = "close")
	public ExecutorService sseExecutor() {
		// Java 25 virtual threads: SSE tasks are I/O bound (model + MCP + DB).
		return Executors.newVirtualThreadPerTaskExecutor();
	}

}
