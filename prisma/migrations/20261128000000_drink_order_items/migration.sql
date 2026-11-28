-- CreateTable
CREATE TABLE "DrinkOrderItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "registrationId" TEXT NOT NULL,
    "drinkId" TEXT,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "DrinkOrderItem_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "EventRegistration"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DrinkOrderItem_drinkId_fkey" FOREIGN KEY ("drinkId") REFERENCES "EventDrink"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
