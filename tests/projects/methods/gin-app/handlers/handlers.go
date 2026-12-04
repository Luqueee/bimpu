// Package handlers holds route handlers outside the main package.
package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// Remove deletes a user.
func Remove(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"deleted": c.Param("id")})
}

// Admin serves the authenticated routes.
type Admin struct{}

// Stats reports usage and who asked.
func (Admin) Stats(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"users": 1, "viewer": c.GetHeader("X-Viewer")})
}
