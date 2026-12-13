-- Lets a Cube turn off their public Wrapped page. Additive; existing rows default to visible.
ALTER TABLE "CubeProfile" ADD COLUMN "wrapped_hidden" BOOLEAN NOT NULL DEFAULT false;
