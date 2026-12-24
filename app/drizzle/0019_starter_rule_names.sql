-- Starter rules installed before the names were translated showed raw status words.
UPDATE automation_rule SET name = 'وسوم حالة الطلب: تم البيع' WHERE name = 'وسوم حالة الطلب: won';
--> statement-breakpoint
UPDATE automation_rule SET name = 'وسوم حالة الطلب: خسارة' WHERE name = 'وسوم حالة الطلب: lost';
--> statement-breakpoint
UPDATE automation_rule SET name = 'وسوم حالة الطلب: متروك' WHERE name = 'وسوم حالة الطلب: abandoned';
--> statement-breakpoint
UPDATE automation_rule SET name = 'وسوم حالة الطلب: إعادة فتح' WHERE name = 'وسوم حالة الطلب: open';
