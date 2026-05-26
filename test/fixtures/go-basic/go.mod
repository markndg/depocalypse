module example.com/go-basic

go 1.22

require (
	github.com/gorilla/mux v1.8.1
	golang.org/x/crypto v0.23.0
)

replace github.com/old/thing => ../local/thing
