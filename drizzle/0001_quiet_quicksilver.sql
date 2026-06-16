CREATE TABLE `agentLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`refundRequestId` int NOT NULL,
	`toolName` varchar(100) NOT NULL,
	`toolInput` json,
	`toolOutput` json,
	`reasoning` longtext,
	`timestamp` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `agentLogs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`name` varchar(255) NOT NULL,
	`phone` varchar(20),
	`accountStatus` enum('active','inactive','suspended') NOT NULL DEFAULT 'active',
	`joinedAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `customers_id` PRIMARY KEY(`id`),
	CONSTRAINT `customers_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`customerId` int NOT NULL,
	`productId` int NOT NULL,
	`quantity` int NOT NULL,
	`totalPrice` decimal(10,2) NOT NULL,
	`orderDate` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `orders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sku` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`category` varchar(100) NOT NULL,
	`price` decimal(10,2) NOT NULL,
	`isReturnable` int NOT NULL DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_sku_unique` UNIQUE(`sku`)
);
--> statement-breakpoint
CREATE TABLE `refundPolicy` (
	`id` int AUTO_INCREMENT NOT NULL,
	`version` int NOT NULL,
	`content` longtext NOT NULL,
	`returnWindowDays` int NOT NULL DEFAULT 30,
	`nonReturnableCategories` json,
	`conditionRequirements` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `refundPolicy_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `refundRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`customerId` int NOT NULL,
	`orderId` int NOT NULL,
	`reason` text NOT NULL,
	`productCondition` enum('unopened','like_new','good','fair','poor') NOT NULL,
	`status` enum('pending','approved','denied') NOT NULL DEFAULT 'pending',
	`agentDecision` text,
	`agentReasoning` longtext,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`decidedAt` timestamp,
	CONSTRAINT `refundRequests_id` PRIMARY KEY(`id`)
);
