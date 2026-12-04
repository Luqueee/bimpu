package main

import "github.com/gofiber/fiber/v3"

type input struct {
	Email string `json:"email"`
}

func strict(c fiber.Ctx) error {
	var body input
	if err := c.Bind().JSON(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid_json"})
	}
	if body.Email == "" {
		return c.Status(fiber.StatusUnprocessableEntity).JSON(fiber.Map{"error": "email_required"})
	}
	return c.Status(fiber.StatusOK).JSON(fiber.Map{"email": body.Email})
}

func relaxed(c fiber.Ctx) error {
	var body input
	if err := c.Bind().JSON(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid_json"})
	}
	return c.Status(fiber.StatusOK).JSON(fiber.Map{"email": body.Email})
}
