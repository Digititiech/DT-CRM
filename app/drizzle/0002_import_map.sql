CREATE TABLE "import_map" (
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"internal_id" text NOT NULL,
	CONSTRAINT "import_map_source_kind_external_id_pk" PRIMARY KEY("source","kind","external_id")
);
